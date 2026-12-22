package openaiapi

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"sort"
	"strings"
	"sync"

	"github.com/rsxdalv/TTS-WebUI/core/internal/httpjson"
)

// RegisterPath is where an engine process registers the OpenAI-compatible server
// it runs (the harness of tts_webui_extension.openai_tts_api, which the Python
// server answered at the same path). Routes and answers keep the harness's shapes:
//
//	POST   /tts_webui/proxy/register          {"model","url","api_key"}  201 {"registered","url"}
//	GET    /tts_webui/proxy/register          {"registrations":[{"model","url","has_api_key"}]}
//	DELETE /tts_webui/proxy/register/{model}  {"unregistered"}, 404 when unknown
const RegisterPath = "/tts_webui/proxy/register"

// Registration is a model served by another HTTP server (an engine process).
type Registration struct {
	Model  string
	URL    string // base URL, no trailing slash
	APIKey string // sent to that server as the Bearer key; the client's key never goes on
}

// Registry is the registrations, in memory: an engine registers when it starts
// and unregisters when it stops.
type Registry struct {
	mu sync.RWMutex
	m  map[string]Registration
}

func newRegistry() *Registry { return &Registry{m: map[string]Registration{}} }

// Set adds or replaces a registration.
func (r *Registry) Set(reg Registration) {
	r.mu.Lock()
	r.m[reg.Model] = reg
	r.mu.Unlock()
}

// Get returns the registration of a model.
func (r *Registry) Get(model string) (Registration, bool) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	reg, ok := r.m[model]
	return reg, ok
}

// Remove drops a registration and says whether there was one.
func (r *Registry) Remove(model string) bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	_, ok := r.m[model]
	delete(r.m, model)
	return ok
}

// removeIfURL drops a registration that still points at url: the engine behind
// it did not answer, and a newer registration of the same model must stay.
func (r *Registry) removeIfURL(model, u string) {
	r.mu.Lock()
	if reg, ok := r.m[model]; ok && reg.URL == u {
		delete(r.m, model)
	}
	r.mu.Unlock()
}

// List is the registrations sorted by model.
func (r *Registry) List() []Registration {
	r.mu.RLock()
	out := make([]Registration, 0, len(r.m))
	for _, reg := range r.m {
		out = append(out, reg)
	}
	r.mu.RUnlock()
	sort.Slice(out, func(i, j int) bool { return out[i].Model < out[j].Model })
	return out
}

func validModel(m string) bool {
	return m != "" && len(m) <= 200 && !strings.ContainsAny(m, "\x00\r\n\t")
}

// newRegistration validates a registration. The URL must be http or https with
// a host; the key is a short single line.
func newRegistration(model, rawURL, key string) (Registration, error) {
	if !validModel(model) {
		return Registration{}, errors.New("model must be a short single-line name")
	}
	u, err := url.Parse(strings.TrimSpace(rawURL))
	if err != nil || u.Host == "" {
		return Registration{}, errors.New("url must be an http or https address")
	}
	if u.Scheme != "http" && u.Scheme != "https" {
		return Registration{}, fmt.Errorf("URL scheme '%s' is not allowed. Use 'http' or 'https'", u.Scheme)
	}
	if len(key) > 512 || strings.ContainsAny(key, "\x00\r\n") {
		return Registration{}, errors.New("api_key must be a short single-line string")
	}
	u.RawQuery, u.Fragment = "", ""
	return Registration{Model: model, URL: strings.TrimRight(u.String(), "/"), APIKey: key}, nil
}

// localPeer says whether a request comes from a program on this machine: a
// loopback peer and no forwarding header (a reverse proxy on this host would
// make a remote client look local). Engine processes are such programs.
func localPeer(r *http.Request) bool {
	for _, h := range []string{"X-Forwarded-For", "Forwarded", "X-Real-Ip", "X-Forwarded-Host"} {
		if r.Header.Get(h) != "" {
			return false
		}
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return false
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsLoopback()
}

func detail(w http.ResponseWriter, code int, msg string) {
	httpjson.Write(w, code, map[string]string{"detail": msg})
}

// registerAPI answers RegisterPath. The harness sends no key, so a program on
// this machine may register without one; anyone else needs the API key.
func (s *Server) registerAPI(w http.ResponseWriter, r *http.Request) {
	if !s.authorized(r) && !localPeer(r) {
		w.Header().Set("WWW-Authenticate", "Bearer")
		apiError(w, http.StatusUnauthorized, "invalid_request_error", "invalid API key")
		return
	}
	rest := strings.TrimPrefix(r.URL.Path, RegisterPath)
	switch {
	case r.Method == http.MethodPost && rest == "":
		var in struct {
			Model  string  `json:"model"`
			URL    string  `json:"url"`
			APIKey *string `json:"api_key"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 1<<16)).Decode(&in); err != nil {
			detail(w, http.StatusUnprocessableEntity, "body must be {model, url, api_key?}")
			return
		}
		key := ""
		if in.APIKey != nil {
			key = *in.APIKey
		}
		reg, err := newRegistration(in.Model, in.URL, key)
		if err != nil {
			detail(w, http.StatusUnprocessableEntity, err.Error())
			return
		}
		s.reg.Set(reg)
		s.opts.Logf("openaiapi: registered %q -> %s", reg.Model, reg.URL)
		httpjson.Write(w, http.StatusCreated, map[string]string{"registered": reg.Model, "url": reg.URL})
	case r.Method == http.MethodGet && rest == "":
		list := []map[string]any{}
		for _, reg := range s.liveRegistrations() {
			list = append(list, map[string]any{"model": reg.Model, "url": reg.URL, "has_api_key": reg.APIKey != ""})
		}
		httpjson.Write(w, http.StatusOK, map[string]any{"registrations": list})
	case r.Method == http.MethodDelete && strings.HasPrefix(rest, "/") && len(rest) > 1:
		model, err := url.PathUnescape(rest[1:])
		if err != nil || !s.reg.Remove(model) {
			detail(w, http.StatusNotFound, fmt.Sprintf("No proxy registered for model '%s'", model))
			return
		}
		s.opts.Logf("openaiapi: unregistered %q", model)
		httpjson.Write(w, http.StatusOK, map[string]string{"unregistered": model})
	default:
		http.NotFound(w, r)
	}
}
