package openaiapi

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/httpjson"
	"github.com/rsxdalv/TTS-WebUI/core/internal/pausetags"
)

// Engines is what the listener asks the rest of the app about engine processes
// (own-venv extensions that serve their model through the harness).
type Engines interface {
	// PackageFor names the engine that serves a model: the entry of the extension
	// catalog with that "openai_model". Empty when no engine does.
	PackageFor(model string) string
	// Models lists the models of the engines that can be started.
	Models() []string
	// Ensure starts the engine when it is not running, with proxyHost as its
	// OPENAI_PROXY_HOST (where it registers), and returns when its process is
	// ready. The error text is shown to the API client.
	Ensure(ctx context.Context, pkg, proxyHost string) error
}

const (
	maxSpeechBody = 4 << 20
	voicesPrefix  = "/v1/audio/voices/"
	// defaultRegisterWait is how long a request waits for an engine it started to
	// register its model (loading a model into memory can take a while).
	defaultRegisterWait = 90 * time.Second
)

// Registry is the registrations, for the launcher and tests.
func (s *Server) Registry() *Registry { return s.reg }

// ProxyHost is the address engines register with: the listener, on the address it
// really listens on (loopback when it listens on every interface). Empty when it
// does not listen.
func (s *Server) ProxyHost() string {
	s.mu.Lock()
	ln := s.ln
	s.mu.Unlock()
	if ln == nil {
		return ""
	}
	a, ok := ln.Addr().(*net.TCPAddr)
	if !ok {
		return ""
	}
	ip := a.IP
	if ip == nil || ip.IsUnspecified() {
		ip = net.IPv4(127, 0, 0, 1)
	}
	return "http://" + net.JoinHostPort(ip.String(), strconv.Itoa(a.Port))
}

func (s *Server) engineFor(model string) string {
	if s.opts.Engines == nil || !validModel(model) {
		return ""
	}
	return s.opts.Engines.PackageFor(model)
}

// ensure starts the engine of a model when needed and waits until the model is
// registered.
func (s *Server) ensure(ctx context.Context, model, pkg string) (Registration, error) {
	host := s.ProxyHost()
	if host == "" {
		return Registration{}, fmt.Errorf("the OpenAI TTS API is not listening")
	}
	if err := s.opts.Engines.Ensure(ctx, pkg, host); err != nil {
		return Registration{}, err
	}
	wait := s.opts.RegisterWait
	if wait <= 0 {
		wait = defaultRegisterWait
	}
	deadline := time.NewTimer(wait)
	defer deadline.Stop()
	tick := time.NewTicker(100 * time.Millisecond)
	defer tick.Stop()
	for {
		if reg, ok := s.reg.Get(model); ok {
			return reg, nil
		}
		select {
		case <-ctx.Done():
			return Registration{}, ctx.Err()
		case <-deadline.C:
			return Registration{}, fmt.Errorf("the engine %s is running but did not register the model %q with the API; an engine that was started from its own page before the API was running has to be stopped and started again", pkg, model)
		case <-tick.C:
		}
	}
}

// registered finds the registration of a model, starting its engine when there is
// none and the catalog names one. ok is false when this listener does not serve
// the model (the Python server may); an error is written and handled is true.
func (s *Server) registered(w http.ResponseWriter, r *http.Request, model string) (reg Registration, ok, handled bool) {
	if reg, ok := s.reg.Get(model); ok {
		return reg, true, false
	}
	pkg := s.engineFor(model)
	if pkg == "" {
		return Registration{}, false, false
	}
	reg, err := s.ensure(r.Context(), model, pkg)
	if err != nil {
		if r.Context().Err() == nil {
			apiError(w, http.StatusServiceUnavailable, "server_error", err.Error())
		}
		return Registration{}, false, true
	}
	return reg, true, false
}

// forwardTo sends the request to the engine that registered, streamed. The
// client's key stays here: the engine gets its own key, or none. A stream that
// fails before any audio is answered 502 with the engine's error (stream.go); one
// that the engine cuts off later has the client's connection cut off too.
func (s *Server) forwardTo(w http.ResponseWriter, r *http.Request, reg Registration, body []byte, stream bool) {
	target, err := url.Parse(reg.URL)
	if err != nil {
		apiError(w, http.StatusBadGateway, "server_error", "bad engine address")
		return
	}
	if body != nil {
		r.Body = io.NopCloser(bytes.NewReader(body))
		r.ContentLength = int64(len(body))
	}
	proxy := &httputil.ReverseProxy{
		Rewrite: func(pr *httputil.ProxyRequest) {
			pr.SetURL(target)
			pr.Out.Host = target.Host
			pr.Out.Header.Del("Authorization")
			if reg.APIKey != "" {
				pr.Out.Header.Set("Authorization", "Bearer "+reg.APIKey)
			}
		},
		FlushInterval: -1,
		ErrorHandler: func(w http.ResponseWriter, _ *http.Request, err error) {
			// The client left (r is the client's request): that says nothing about
			// the engine, and nobody is there to answer.
			if r.Context().Err() != nil {
				return
			}
			var failed *streamFailure
			if errors.As(err, &failed) {
				apiError(w, http.StatusBadGateway, "server_error", fmt.Sprintf("the engine of the model %q failed: %s", reg.Model, failed.reason))
				return
			}
			// A stopped engine that could not unregister: forget it, the next
			// request starts it again.
			s.reg.removeIfURL(reg.Model, reg.URL)
			apiError(w, http.StatusBadGateway, "server_error", fmt.Sprintf("the engine of the model %q did not answer; it may have stopped, try again", reg.Model))
		},
	}
	if stream {
		proxy.ModifyResponse = awaitAudio
	}
	proxy.ServeHTTP(w, r)
}

// speech serves POST /v1/audio/speech: to the engine that registered the model,
// started on demand, and otherwise a 404. For flac, opus, pcm, mp3
// and aac (and no streaming) the answer is made here: the engine is asked for WAV
// and the WAV that comes back is converted (see convert.go). An input with
// [pause:500] tags is spoken in stretches and joined here (pauses.go). The model
// global_preset is turned into the preset's own model first (presets.go).
func (s *Server) speech(w http.ResponseWriter, r *http.Request) {
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxSpeechBody))
	if err != nil {
		apiError(w, http.StatusRequestEntityTooLarge, "invalid_request_error", "the request is too large")
		return
	}
	body, ok := s.resolveSpeech(w, body)
	if !ok {
		return
	}
	var req struct {
		Model  string `json:"model"`
		Format string `json:"response_format"`
		Stream bool   `json:"stream"`
		Input  any    `json:"input"`
	}
	if json.Unmarshal(body, &req) != nil {
		req.Model, req.Format, req.Stream, req.Input = "", "", false, nil // not JSON: no model, so noModel refuses it
	}
	input, _ := req.Input.(string)
	if parts, tagged, err := pausetags.Split(input); tagged {
		var doc map[string]json.RawMessage
		switch {
		case err != nil:
			apiError(w, http.StatusBadRequest, "invalid_request_error", err.Error())
		case json.Unmarshal(body, &doc) != nil:
			apiError(w, http.StatusBadRequest, "invalid_request_error", "the request is not valid JSON")
		default:
			s.speechWithPauses(w, r, req.Model, req.Format, req.Stream, doc, parts)
		}
		return
	}
	if f, ok := formatToConvert(req.Format, req.Stream); ok {
		if wavBody, ok := withWAVFormat(body); ok {
			s.speechConverted(w, r, req.Model, f, wavBody)
			return
		}
	}
	s.dispatchSpeech(w, r, req.Model, body, req.Stream)
}

// dispatchSpeech sends a speech request to the engine of the model.
func (s *Server) dispatchSpeech(w http.ResponseWriter, r *http.Request, model string, body []byte, stream bool) {
	if model != "" {
		reg, ok, handled := s.registered(w, r, model)
		if handled {
			return
		}
		if ok {
			s.forwardTo(w, r, reg, body, stream)
			return
		}
	}
	if s.speaksLocally(r.Context(), model) {
		s.speakLocal(w, r, model, body)
		return
	}
	s.noModel(w, model)
}

// noModel answers a request for a model no engine serves: nothing registered it
// and no installed engine's catalog entry names it (openai_model).
func (s *Server) noModel(w http.ResponseWriter, model string) {
	if model == "" {
		apiError(w, http.StatusBadRequest, "invalid_request_error", "the model is required")
		return
	}
	apiError(w, http.StatusNotFound, "invalid_request_error",
		fmt.Sprintf("The model %q does not exist: GET /v1/audio/models lists the models this server can serve", model))
}

// voices serves GET /v1/audio/voices/{model} the same way.
func (s *Server) voices(w http.ResponseWriter, r *http.Request) {
	model, err := url.PathUnescape(strings.TrimPrefix(r.URL.Path, voicesPrefix))
	if err == nil && model == PresetModel {
		s.presetVoices(w)
		return
	}
	if err == nil && model != "" && !strings.Contains(model, "/") {
		reg, ok, handled := s.registered(w, r, model)
		if handled {
			return
		}
		if ok {
			s.forwardTo(w, r, reg, nil, false)
			return
		}
		if s.speaksLocally(r.Context(), model) {
			s.localVoices(w, r, model)
			return
		}
	}
	s.noModel(w, model)
}

// models serves GET /v1/audio/models: the models of the engines that can be
// started, the registered ones and, when presets are saved, global_preset.
func (s *Server) models(w http.ResponseWriter, r *http.Request) {
	items := []map[string]string{}
	for _, id := range s.modelIDs(r) {
		items = append(items, map[string]string{"id": id})
	}
	httpjson.Write(w, http.StatusOK, map[string]any{"models": items})
}

// modelIDs is every model once.
func (s *Server) modelIDs(r *http.Request) []string {
	seen := map[string]bool{}
	var ids []string
	add := func(id string) {
		if id != "" && !seen[id] {
			seen[id] = true
			ids = append(ids, id)
		}
	}
	if s.opts.Engines != nil {
		for _, id := range s.opts.Engines.Models() {
			add(id)
		}
	}
	for _, reg := range s.liveRegistrations() {
		add(reg.Model)
	}
	for _, id := range s.localSpeakers(r.Context()) {
		add(id)
	}
	if s.hasPresets() {
		add(PresetModel)
	}
	return ids
}

// openAIModel is a model as OpenAI's /v1/models lists it.
func openAIModel(id string) map[string]any {
	return map[string]any{"id": id, "object": "model", "created": 0, "owned_by": "tts-webui"}
}

// openAIModels serves GET /v1/models, the list clients such as Open WebUI use to
// check a provider: {"object":"list","data":[{"id":...,"object":"model"}]}.
func (s *Server) openAIModels(w http.ResponseWriter, r *http.Request) {
	data := []map[string]any{}
	for _, id := range s.modelIDs(r) {
		data = append(data, openAIModel(id))
	}
	httpjson.Write(w, http.StatusOK, map[string]any{"object": "list", "data": data})
}

// openAIModelByID serves GET /v1/models/{id}.
func (s *Server) openAIModelByID(w http.ResponseWriter, r *http.Request) {
	id, err := url.PathUnescape(strings.TrimPrefix(r.URL.Path, "/v1/models/"))
	if err == nil && id != "" {
		for _, m := range s.modelIDs(r) {
			if m == id {
				httpjson.Write(w, http.StatusOK, openAIModel(id))
				return
			}
		}
	}
	apiError(w, http.StatusNotFound, "invalid_request_error", fmt.Sprintf("The model %q does not exist", id))
}

// alive says whether something accepts connections at a registration's address.
func alive(reg Registration) bool {
	u, err := url.Parse(reg.URL)
	if err != nil || u.Host == "" {
		return false
	}
	host := u.Host
	if u.Port() == "" {
		port := "80"
		if u.Scheme == "https" {
			port = "443"
		}
		host = net.JoinHostPort(u.Hostname(), port)
	}
	c, err := net.DialTimeout("tcp", host, 300*time.Millisecond)
	if err != nil {
		return false
	}
	_ = c.Close()
	return true
}

// liveRegistrations is the registry without the engines that are gone: one that
// was killed could not unregister, and would stay in the lists until a request
// failed against it.
func (s *Server) liveRegistrations() []Registration {
	var out []Registration
	for _, reg := range s.reg.List() {
		if alive(reg) {
			out = append(out, reg)
		} else {
			s.reg.removeIfURL(reg.Model, reg.URL)
		}
	}
	return out
}
