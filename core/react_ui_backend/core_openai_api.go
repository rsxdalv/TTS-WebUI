package react_ui_backend

// OpenAI TTS API page: the Go-core side of the tab of the extension
// tts_webui_extension.openai_tts_api. That extension runs an OpenAI-compatible
// TTS server (FastAPI, port 7778 by default) inside the Gradio host process.
// These routes are the browser's way to configure it, see whether it runs, start
// it, try it and look at what it offers, without the Gradio tab:
//
//	GET  /api/go-data/openai-api           settings and status
//	PUT  /api/go-data/openai-api           host, port, auto_start, api_key (write only)
//	POST /api/go-data/openai-api/activate  starts the listener (no Gradio needed)
//	POST /api/go-data/openai-api/stop      stops it
//	POST /api/go-data/openai-api/restart   stop and start: applies a new host or port
//	GET  /api/go-data/openai-api/backend   what the running server lists: models, voices, proxies
//	GET  /api/go-data/openai-api/voices?model=  the voices of one model
//	POST /api/go-data/openai-api/speech    one speech request through the running server
//	GET  /api/go-data/openai-api/presets   the voice presets file (data/api/presets/global.json)
//	PUT  /api/go-data/openai-api/presets   saves it, then asks a running Gradio host to reload it
//	GET  /api/go-data/openai-api/chatterbox-voices  the file names in voices/chatterbox
//
// The settings are the section extension_openai_tts_api of config.json that the
// extension reads: host (default 0.0.0.0), port (7778), api_key, auto_start.
// The key goes in with PUT and never comes out: no answer carries one, and the
// calls to the server add it here. OPENAI_API_KEY in the environment wins over
// the saved key, as it does in the extension.
//
// Only the browser on this machine may change settings, start the server or
// generate (same rule as core_openai.go): a LAN device can read the status.
//
// The listener itself is the Go core's (internal/openaiapi, started and stopped
// through the control API). The models that still run in the Gradio host are
// answered by the extension's Python server behind it, on an internal port. The
// host keeps the presets in memory, so a save is followed by its endpoint
// open_ai_api_reload_presets (tts_webui/gradio/openai_api_endpoints.py).

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

func init() {
	RegisterClaim(Claim{
		Switch: "core-openai-api",
		Patterns: []string{
			"GET /api/go-data/openai-api",
			"PUT /api/go-data/openai-api",
			"POST /api/go-data/openai-api/activate",
			"POST /api/go-data/openai-api/stop",
			"POST /api/go-data/openai-api/restart",
			"GET /api/go-data/openai-api/backend",
			"GET /api/go-data/openai-api/voices",
			"POST /api/go-data/openai-api/speech",
			"GET /api/go-data/openai-api/presets",
			"PUT /api/go-data/openai-api/presets",
			"GET /api/go-data/openai-api/chatterbox-voices",
		},
		Handler: func(d Deps) http.Handler { return newOpenAIAPI(d) },
	})
}

const (
	apiSection     = "extension_openai_tts_api"
	apiDefaultHost = "0.0.0.0"
	apiDefaultPort = 7778
)

// apiConfig is the section with the extension's defaults filled in.
type apiConfig struct {
	Host      string
	Port      int
	Key       string
	AutoStart bool
}

func apiConfigOf(section map[string]json.RawMessage) apiConfig {
	c := apiConfig{Host: apiDefaultHost, Port: apiDefaultPort}
	var s string
	if json.Unmarshal(section["host"], &s) == nil && s != "" {
		c.Host = s
	}
	var f float64
	if json.Unmarshal(section["port"], &f) == nil && f >= 1 && f <= 65535 {
		c.Port = int(f)
	}
	if json.Unmarshal(section["api_key"], &s) == nil {
		c.Key = strings.TrimSpace(s)
	}
	_ = json.Unmarshal(section["auto_start"], &c.AutoStart)
	return c
}

func wildcardHost(h string) bool { return h == "" || h == "0.0.0.0" || h == "::" || h == "[::]" }

// dial is the address to reach the server on from this machine.
func (c apiConfig) dial() string {
	h := c.Host
	if wildcardHost(h) {
		h = "127.0.0.1"
	}
	return net.JoinHostPort(strings.Trim(h, "[]"), strconv.Itoa(c.Port))
}

// exposed says whether the server listens beyond this machine.
func (c apiConfig) exposed() bool {
	if wildcardHost(c.Host) {
		return true
	}
	if c.Host == "localhost" {
		return false
	}
	ip := net.ParseIP(strings.Trim(c.Host, "[]"))
	return ip == nil || !ip.IsLoopback()
}

// validAPIHost accepts a wildcard, localhost or an IP address: a host name or a
// URL here would point the calls of this machine somewhere else.
func validAPIHost(h string) bool {
	if wildcardHost(h) || h == "localhost" {
		return true
	}
	return net.ParseIP(strings.Trim(h, "[]")) != nil
}

type apiView struct {
	Host      string `json:"host"`
	Port      int    `json:"port"`
	AutoStart bool   `json:"auto_start"`
	// KeySet: a key is saved. KeyFromEnv: OPENAI_API_KEY is set for the app, which
	// the extension prefers over the saved key. Neither answer carries the key.
	KeySet     bool   `json:"api_key_set"`
	KeyFromEnv bool   `json:"api_key_from_env"`
	Running    bool   `json:"running"`
	BaseURL    string `json:"base_url"`
	// Exposed: the settings listen beyond this machine. Limited: the listener
	// is (or, started now, would be) on this machine only because no key is set.
	Exposed bool   `json:"exposed"`
	Limited bool   `json:"limited"`
	Bound   string `json:"bound"`
	// LegacyUp: the Python server behind the listener answers (models that have
	// not moved to their own engine need it, and so Gradio).
	LegacyUp bool `json:"legacy_up"`
}

type openAIAPI struct {
	root    string
	core    *Core
	backend string // the Gradio address, for activate
	auth    string
	lookup  func(string) string
	client  *http.Client
}

func newOpenAIAPI(d Deps) http.Handler {
	lookup := d.Lookup
	if lookup == nil {
		lookup = func(string) string { return "" }
	}
	return &openAIAPI{root: d.Root, core: d.Core, backend: d.GradioBackend, auth: d.GradioAuth, lookup: lookup, client: &http.Client{Timeout: 10 * time.Minute}}
}

func loadNamedSection(ctx context.Context, core *Core, name string) (map[string]json.RawMessage, error) {
	var doc map[string]json.RawMessage
	if err := core.getJSON(ctx, "/api/config", &doc); err != nil {
		return nil, err
	}
	section := map[string]json.RawMessage{}
	if raw, ok := doc[name]; ok {
		_ = json.Unmarshal(raw, &section)
		if section == nil {
			section = map[string]json.RawMessage{}
		}
	}
	return section, nil
}

// effectiveKey is the key the server expects: the environment, then the saved one.
func (a *openAIAPI) effectiveKey(c apiConfig) (key string, fromEnv bool) {
	if k := strings.TrimSpace(a.lookup("OPENAI_API_KEY")); k != "" {
		return k, true
	}
	return c.Key, false
}

// probe asks the server's root page, which names the extension's API, so another
// program on the port is not taken for it.
func (a *openAIAPI) probe(ctx context.Context, c apiConfig) bool {
	ctx, cancel := context.WithTimeout(ctx, 1500*time.Millisecond)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "http://"+c.dial()+"/", nil)
	if err != nil {
		return false
	}
	resp, err := a.client.Do(req)
	if err != nil {
		return false
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(io.LimitReader(resp.Body, 8<<10))
	return resp.StatusCode == http.StatusOK && bytes.Contains(b, []byte("OpenAI-compatible"))
}

// listenerStatus is the Go listener's own state, from the control API.
type listenerStatus struct {
	Running  bool   `json:"running"`
	Bound    string `json:"bound"`
	Limited  bool   `json:"limited"`
	LegacyUp bool   `json:"legacy_up"`
}

func (a *openAIAPI) listener(ctx context.Context) (listenerStatus, bool) {
	var st listenerStatus
	return st, a.core.getJSON(ctx, "/api/openai-api/status", &st) == nil
}

func (a *openAIAPI) view(ctx context.Context, c apiConfig) apiView {
	key, fromEnv := a.effectiveKey(c)
	exposed := c.exposed()
	v := apiView{
		Host: c.Host, Port: c.Port, AutoStart: c.AutoStart,
		KeySet: c.Key != "", KeyFromEnv: fromEnv,
		BaseURL: "http://localhost:" + strconv.Itoa(c.Port) + "/v1",
		Exposed: exposed, Limited: exposed && key == "",
	}
	if st, ok := a.listener(ctx); ok {
		v.Running, v.Bound, v.LegacyUp = st.Running, st.Bound, st.LegacyUp
		if st.Running {
			v.Limited = st.Limited
		}
	} else {
		v.Running = a.probe(ctx, c)
	}
	return v
}

type apiPut struct {
	Host      *string         `json:"host"`
	Port      *int            `json:"port"`
	AutoStart *bool           `json:"auto_start"`
	APIKey    json.RawMessage `json:"api_key"` // null removes, a string sets
}

func (a *openAIAPI) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	switch r.Method + " " + r.URL.Path {
	case "GET /api/go-data/openai-api":
		a.get(w, r)
	case "PUT /api/go-data/openai-api":
		a.put(w, r)
	case "POST /api/go-data/openai-api/activate":
		a.control(w, r, "start")
	case "POST /api/go-data/openai-api/stop":
		a.control(w, r, "stop")
	case "POST /api/go-data/openai-api/restart":
		a.control(w, r, "restart")
	case "GET /api/go-data/openai-api/backend":
		a.backendInfo(w, r)
	case "GET /api/go-data/openai-api/voices":
		a.voices(w, r)
	case "POST /api/go-data/openai-api/speech":
		a.speech(w, r)
	case "GET /api/go-data/openai-api/presets":
		a.getPresets(w)
	case "PUT /api/go-data/openai-api/presets":
		a.putPresets(w, r)
	case "GET /api/go-data/openai-api/chatterbox-voices":
		a.chatterboxVoices(w)
	default:
		http.NotFound(w, r)
	}
}

func (a *openAIAPI) config(w http.ResponseWriter, r *http.Request) (apiConfig, bool) {
	section, err := loadNamedSection(r.Context(), a.core, apiSection)
	if err != nil {
		coreError(w, err)
		return apiConfig{}, false
	}
	return apiConfigOf(section), true
}

func (a *openAIAPI) localOnly(w http.ResponseWriter, r *http.Request) bool {
	if thisMachine(r) {
		return true
	}
	writeAPIError(w, http.StatusForbidden, "the OpenAI TTS API can be changed and used only from the machine TTS WebUI runs on")
	return false
}

func (a *openAIAPI) get(w http.ResponseWriter, r *http.Request) {
	c, ok := a.config(w, r)
	if !ok {
		return
	}
	writeJSONStatus(w, http.StatusOK, a.view(r.Context(), c))
}

func (a *openAIAPI) put(w http.ResponseWriter, r *http.Request) {
	if !a.localOnly(w, r) || !requireJSON(w, r) {
		return
	}
	body, ok := readBody(w, r)
	if !ok {
		return
	}
	var in apiPut
	dec := json.NewDecoder(bytes.NewReader(body))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&in); err != nil || dec.More() {
		writeAPIError(w, http.StatusBadRequest, "body must be one JSON object with known fields")
		return
	}
	if in.Host != nil && (!validAPIHost(strings.TrimSpace(*in.Host)) || badText(*in.Host)) {
		writeAPIError(w, http.StatusBadRequest, "host must be 0.0.0.0, localhost or an IP address")
		return
	}
	if in.Port != nil && (*in.Port < 1 || *in.Port > 65535) {
		writeAPIError(w, http.StatusBadRequest, "port must be between 1 and 65535")
		return
	}
	section, err := loadNamedSection(r.Context(), a.core, apiSection)
	if err != nil {
		coreError(w, err)
		return
	}
	set := func(k string, v any) {
		b, _ := json.Marshal(v)
		section[k] = b
	}
	if in.Host != nil {
		set("host", strings.TrimSpace(*in.Host))
	}
	if in.Port != nil {
		set("port", *in.Port)
	}
	if in.AutoStart != nil {
		set("auto_start", *in.AutoStart)
	}
	if in.APIKey != nil {
		if string(in.APIKey) == "null" {
			delete(section, "api_key")
		} else {
			var k string
			if json.Unmarshal(in.APIKey, &k) != nil || strings.TrimSpace(k) == "" || len(k) > 256 || badText(k) {
				writeAPIError(w, http.StatusBadRequest, "api_key must be null or a short single-line string")
				return
			}
			set("api_key", strings.TrimSpace(k))
		}
	}
	payload, _ := json.Marshal(map[string]any{"namespace": apiSection, "values": section})
	resp, err := a.core.do(r.Context(), http.MethodPost, "/api/config/replace-section", bytes.NewReader(payload), "application/json")
	if err != nil {
		coreError(w, err)
		return
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		writeAPIError(w, http.StatusBadGateway, "the core refused the settings")
		return
	}
	writeJSONStatus(w, http.StatusOK, a.view(r.Context(), apiConfigOf(section)))
}

// control starts, stops or restarts the Go listener through the control API.
// Nothing here needs Gradio: the models that still run in the Gradio host are
// answered by the Python server behind the listener, when it is up.
func (a *openAIAPI) control(w http.ResponseWriter, r *http.Request, op string) {
	if !a.localOnly(w, r) {
		return
	}
	resp, err := a.core.do(r.Context(), http.MethodPost, "/api/openai-api/"+op, strings.NewReader("{}"), "application/json")
	if err != nil {
		coreError(w, err)
		return
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		var e struct {
			Error string `json:"error"`
		}
		_ = json.NewDecoder(io.LimitReader(resp.Body, 1<<16)).Decode(&e)
		if e.Error == "" {
			e.Error = "the core could not " + op + " the OpenAI TTS API"
		}
		writeAPIError(w, http.StatusConflict, e.Error)
		return
	}
	c, ok := a.config(w, r)
	if !ok {
		return
	}
	writeJSONStatus(w, http.StatusOK, a.view(r.Context(), c))
}

// call sends one request to the running server with the key, or answers 409
// when it does not run.
func (a *openAIAPI) call(w http.ResponseWriter, r *http.Request, c apiConfig, method, path string, body []byte) (*http.Response, bool) {
	if !a.probe(r.Context(), c) {
		writeAPIError(w, http.StatusConflict, "the OpenAI TTS API is not running")
		return nil, false
	}
	var rd io.Reader
	if body != nil {
		rd = bytes.NewReader(body)
	}
	req, err := http.NewRequestWithContext(r.Context(), method, "http://"+c.dial()+path, rd)
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "bad request")
		return nil, false
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if key, _ := a.effectiveKey(c); key != "" {
		req.Header.Set("Authorization", "Bearer "+key)
	}
	resp, err := a.client.Do(req)
	if err != nil {
		writeAPIError(w, http.StatusBadGateway, "the OpenAI TTS API did not answer")
		return nil, false
	}
	return resp, true
}

// backendInfo lists what the running server offers; a part that failed is null
// and named in errors.
func (a *openAIAPI) backendInfo(w http.ResponseWriter, r *http.Request) {
	c, ok := a.config(w, r)
	if !ok {
		return
	}
	out := map[string]any{}
	errs := map[string]string{}
	for _, p := range []struct{ name, path string }{
		{"models", "/v1/audio/models"},
		{"voices", "/v1/audio/voices"},
		{"proxies", "/tts_webui/proxy/register"},
	} {
		resp, ok := a.call(w, r, c, http.MethodGet, p.path, nil)
		if !ok {
			return // the answer is written: not running
		}
		data, _ := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
		resp.Body.Close()
		var v any
		if resp.StatusCode != http.StatusOK || json.Unmarshal(data, &v) != nil {
			out[p.name] = nil
			errs[p.name] = "the server answered " + resp.Status
			continue
		}
		out[p.name] = v
	}
	out["errors"] = errs
	writeJSONStatus(w, http.StatusOK, out)
}

// voices lists the voices of one model; the server's route takes the model as one
// path segment, so a model id with a slash has none.
func (a *openAIAPI) voices(w http.ResponseWriter, r *http.Request) {
	model := r.URL.Query().Get("model")
	if model == "" || len(model) > 200 || badText(model) {
		writeAPIError(w, http.StatusBadRequest, "model is required")
		return
	}
	c, ok := a.config(w, r)
	if !ok {
		return
	}
	resp, ok := a.call(w, r, c, http.MethodGet, "/v1/audio/voices/"+url.PathEscape(model), nil)
	if !ok {
		return
	}
	relay(w, resp)
}

func (a *openAIAPI) speech(w http.ResponseWriter, r *http.Request) {
	if !a.localOnly(w, r) || !requireJSON(w, r) {
		return
	}
	body, ok := readBody(w, r)
	if !ok {
		return
	}
	if !json.Valid(body) {
		writeAPIError(w, http.StatusBadRequest, "body must be JSON")
		return
	}
	c, ok := a.config(w, r)
	if !ok {
		return
	}
	resp, ok := a.call(w, r, c, http.MethodPost, "/v1/audio/speech", body)
	if !ok {
		return
	}
	relay(w, resp)
}

func (a *openAIAPI) presetsPath() string {
	return filepath.Join(a.root, "data", "api", "presets", "global.json")
}

// emptyPresets is what the page gets before any file exists.
const emptyPresets = `{"_version":"1.0.0","global_preset":{}}`

func (a *openAIAPI) getPresets(w http.ResponseWriter) {
	b, err := os.ReadFile(a.presetsPath())
	if errors.Is(err, os.ErrNotExist) {
		b = []byte(emptyPresets)
	} else if err != nil || !json.Valid(b) {
		writeAPIError(w, http.StatusInternalServerError, "the presets file cannot be read")
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(b)
}

// putPresets keeps the file's shape: the extension reads _version "1.0.0" and an
// object global_preset, and converts anything else as an old format.
func (a *openAIAPI) putPresets(w http.ResponseWriter, r *http.Request) {
	if !a.localOnly(w, r) || !requireJSON(w, r) {
		return
	}
	body, ok := readBody(w, r)
	if !ok {
		return
	}
	var doc map[string]json.RawMessage
	var version string
	var presets map[string]json.RawMessage
	if json.Unmarshal(body, &doc) != nil || doc == nil ||
		json.Unmarshal(doc["_version"], &version) != nil || version != "1.0.0" ||
		json.Unmarshal(doc["global_preset"], &presets) != nil || presets == nil {
		writeAPIError(w, http.StatusBadRequest, `body must be {"_version": "1.0.0", "global_preset": {...}}`)
		return
	}
	var pretty bytes.Buffer
	if json.Indent(&pretty, body, "", "    ") != nil {
		writeAPIError(w, http.StatusBadRequest, "body must be JSON")
		return
	}
	pretty.WriteString("\n")
	path := a.presetsPath()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		writeAPIError(w, http.StatusInternalServerError, "the presets folder cannot be made")
		return
	}
	tmp, err := os.CreateTemp(filepath.Dir(path), "global-*.json.tmp")
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "the presets cannot be saved")
		return
	}
	_, werr := tmp.Write(pretty.Bytes())
	cerr := tmp.Close()
	if werr != nil || cerr != nil || os.Rename(tmp.Name(), path) != nil {
		_ = os.Remove(tmp.Name())
		writeAPIError(w, http.StatusInternalServerError, "the presets cannot be saved")
		return
	}
	writeJSONStatus(w, http.StatusOK, map[string]bool{"saved": true, "reloaded": a.reloadPresets(r)})
}

// reloadPresets tells a running Gradio host to read the file again, because it
// keeps the presets in memory. Without Gradio there is nothing running to tell.
func (a *openAIAPI) reloadPresets(r *http.Request) bool {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), 8*time.Second)
	defer cancel()
	call := &gradioCall{route: &gradioRoute{backend: a.backend, auth: a.auth, core: a.core}, ctx: ctx, selfHost: r.Host}
	_, err := call.gradioPredict("/open_ai_api_reload_presets", []any{})
	return err == nil
}

// chatterboxVoices lists the reference voices the Chatterbox presets can name.
func (a *openAIAPI) chatterboxVoices(w http.ResponseWriter) {
	entries, _ := os.ReadDir(filepath.Join(a.root, "voices", "chatterbox"))
	names := []string{}
	for _, e := range entries {
		if !e.IsDir() && strings.HasSuffix(strings.ToLower(e.Name()), ".wav") {
			names = append(names, e.Name())
		}
	}
	writeJSONStatus(w, http.StatusOK, names)
}
