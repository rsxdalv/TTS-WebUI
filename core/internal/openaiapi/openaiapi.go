// Package openaiapi is the OpenAI-compatible speech API of TTS WebUI, served by
// the Go core. It replaces the front door of the extension tts_webui_extension.
// openai_tts_api, whose server was a thread of the Gradio process: clients keep
// the same host, port, key and routes, and the API can be started, stopped and
// restarted without Gradio.
//
// Phase 1 of documentation/core-rewrite/OPENAI-API-OUT-OF-GRADIO.md: this
// listener does the lifecycle, the key, CORS and the lists, and forwards every
// other request to the extension's Python server, which now listens on an
// internal loopback port (LegacyAddr) instead of the public one. Models that
// have moved to their own engine processes will be answered here (phase 2).
//
// Settings are the section extension_openai_tts_api of config.json: host
// (default 0.0.0.0), port (7778), api_key, auto_start. OPENAI_API_KEY in the
// environment wins over the saved key, as in the extension. The key is read on
// every request, so changing it takes effect at once; host and port apply when
// the listener starts.
//
// Exposure (SECURITY-NOTES rule 4): without a key the listener binds to
// 127.0.0.1 even when the settings say another host, and Status says so.
package openaiapi

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	// Section is the config.json section the extension has always used.
	Section = "extension_openai_tts_api"
	// DefaultHost and DefaultPort are the extension's defaults.
	DefaultHost = "0.0.0.0"
	DefaultPort = 7778
	// InfoText is what GET / answers; the page's status probe looks for it.
	InfoText = "OpenAI-compatible Text-to-Speech API with Streaming Support"
)

// ConfigSource reads the config.json document. appconfig.Store is one.
type ConfigSource interface{ Load() ([]byte, error) }

// Settings is the section with the extension's defaults filled in.
type Settings struct {
	Host      string
	Port      int
	Key       string
	AutoStart bool
}

// ReadSettings reads the section from a config.json document. A missing or
// unreadable section gives the defaults.
func ReadSettings(doc []byte) Settings {
	s := Settings{Host: DefaultHost, Port: DefaultPort}
	var all map[string]json.RawMessage
	if json.Unmarshal(doc, &all) != nil {
		return s
	}
	var sec map[string]json.RawMessage
	if json.Unmarshal(all[Section], &sec) != nil {
		return s
	}
	var str string
	if json.Unmarshal(sec["host"], &str) == nil && strings.TrimSpace(str) != "" {
		s.Host = strings.TrimSpace(str)
	}
	var f float64
	if json.Unmarshal(sec["port"], &f) == nil && f >= 1 && f <= 65535 {
		s.Port = int(f)
	}
	if json.Unmarshal(sec["api_key"], &str) == nil {
		s.Key = strings.TrimSpace(str)
	}
	_ = json.Unmarshal(sec["auto_start"], &s.AutoStart)
	return s
}

func wildcard(h string) bool { return h == "" || h == "0.0.0.0" || h == "::" || h == "[::]" }

// loopback says whether a host name or address stays on this machine.
func loopback(h string) bool {
	h = strings.Trim(h, "[]")
	if h == "localhost" {
		return true
	}
	ip := net.ParseIP(h)
	return ip != nil && ip.IsLoopback()
}

// Options configure a Server.
type Options struct {
	Config ConfigSource
	// LegacyAddr is host:port of the Python server that still answers the models
	// that have not moved. Empty: there is none.
	LegacyAddr string
	// Engines starts the engine processes that serve a model themselves. Nil: no
	// model is served that way.
	Engines Engines
	// STT is the engine that serves /v1/audio/transcriptions. Nil: the Python server
	// does.
	STT STT
	// RegisterWait is how long a request waits for a started engine to register
	// its model. Zero is 90 seconds.
	RegisterWait time.Duration
	// FFmpeg returns the path of an ffmpeg for mp3 and aac, or "" when there is
	// none (they are then answered as WAV). Nil: none.
	FFmpeg func() string
	// Lookup reads the environment (OPENAI_API_KEY, AUTO_ACTIVATE_OPENAI_API).
	Lookup func(string) string
	Logf   func(format string, args ...any)
}

// Status is what the control API reports.
type Status struct {
	Running bool   `json:"running"`
	Host    string `json:"host"`
	Port    int    `json:"port"`
	// Bound is the address it listens on while running.
	Bound string `json:"bound"`
	// Limited: it listens on this machine only because no key is set.
	Limited    bool `json:"limited"`
	LegacyPort int  `json:"legacy_port"`
	LegacyUp   bool `json:"legacy_up"`
}

// Server is the listener and its lifecycle.
type Server struct {
	opts  Options
	proxy *httputil.ReverseProxy
	reg   *Registry

	mu      sync.Mutex
	srv     *http.Server
	ln      net.Listener
	bound   string
	limited bool

	cmu    sync.Mutex
	cached Settings
	cachAt time.Time
}

// New makes a stopped Server.
func New(o Options) *Server {
	if o.Logf == nil {
		o.Logf = func(string, ...any) {}
	}
	if o.Lookup == nil {
		o.Lookup = func(string) string { return "" }
	}
	s := &Server{opts: o, reg: newRegistry()}
	if o.LegacyAddr != "" {
		target := &url.URL{Scheme: "http", Host: o.LegacyAddr}
		s.proxy = &httputil.ReverseProxy{
			Rewrite:       func(r *httputil.ProxyRequest) { r.SetURL(target); r.Out.Host = target.Host },
			FlushInterval: -1, // streamed audio goes through as it comes
			ErrorHandler:  s.legacyDown,
		}
	}
	return s
}

func (s *Server) settings() Settings {
	s.cmu.Lock()
	defer s.cmu.Unlock()
	if time.Since(s.cachAt) < time.Second && !s.cachAt.IsZero() {
		return s.cached
	}
	set := Settings{Host: DefaultHost, Port: DefaultPort}
	if s.opts.Config != nil {
		if doc, err := s.opts.Config.Load(); err == nil {
			set = ReadSettings(doc)
		}
	}
	s.cached, s.cachAt = set, time.Now()
	return set
}

// key is the key clients must send: the environment first, then the saved one.
func (s *Server) key() string {
	if k := strings.TrimSpace(s.opts.Lookup("OPENAI_API_KEY")); k != "" {
		return k
	}
	return s.settings().Key
}

// WantsAutoStart says whether the launcher should start the listener with the app.
func (s *Server) WantsAutoStart() bool {
	return s.opts.Lookup("AUTO_ACTIVATE_OPENAI_API") == "1" || s.settings().AutoStart
}

// Status reports the listener now.
func (s *Server) Status() Status {
	set := s.settings()
	st := Status{Host: set.Host, Port: set.Port}
	s.mu.Lock()
	st.Running, st.Bound, st.Limited = s.srv != nil, s.bound, s.limited
	s.mu.Unlock()
	if host, port, err := net.SplitHostPort(s.opts.LegacyAddr); err == nil && host != "" {
		st.LegacyPort, _ = strconv.Atoi(port)
		c, err := net.DialTimeout("tcp", s.opts.LegacyAddr, 300*time.Millisecond)
		if err == nil {
			_ = c.Close()
			st.LegacyUp = true
		}
	}
	return st
}

// Start listens on the configured host and port (loopback when no key is set).
// Starting a running listener changes nothing.
func (s *Server) Start() (Status, error) {
	s.settingsFresh()
	s.mu.Lock()
	if s.srv != nil {
		s.mu.Unlock()
		return s.Status(), nil
	}
	set := s.settings()
	host, limited := set.Host, false
	if !loopback(host) && s.key() == "" {
		host, limited = "127.0.0.1", true
	}
	if wildcard(host) {
		host = ""
	}
	ln, err := net.Listen("tcp", net.JoinHostPort(strings.Trim(host, "[]"), strconv.Itoa(set.Port)))
	if err != nil {
		s.mu.Unlock()
		return s.Status(), fmt.Errorf("the OpenAI TTS API cannot listen on port %d (is another program, or the old Python server, using it?): %w", set.Port, err)
	}
	srv := &http.Server{Handler: s.handler(), ReadHeaderTimeout: 10 * time.Second}
	s.srv, s.ln, s.bound, s.limited = srv, ln, ln.Addr().String(), limited
	s.mu.Unlock()
	go func() {
		if err := srv.Serve(ln); err != nil && !errors.Is(err, http.ErrServerClosed) {
			s.opts.Logf("openaiapi: %v", err)
		}
	}()
	if limited {
		s.opts.Logf("openaiapi: listening on %s only: no API key is set, so %s is not used", s.bound, set.Host)
	} else {
		s.opts.Logf("openaiapi: listening on %s", s.bound)
	}
	return s.Status(), nil
}

func (s *Server) settingsFresh() {
	s.cmu.Lock()
	s.cachAt = time.Time{}
	s.cmu.Unlock()
}

// Stop closes the listener. A request in flight gets a few seconds to finish.
func (s *Server) Stop() Status {
	s.mu.Lock()
	srv := s.srv
	s.srv, s.ln, s.bound, s.limited = nil, nil, "", false
	s.mu.Unlock()
	if srv != nil {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if srv.Shutdown(ctx) != nil {
			_ = srv.Close()
		}
		s.opts.Logf("openaiapi: stopped")
	}
	return s.Status()
}

// Restart applies new host and port.
func (s *Server) Restart() (Status, error) {
	s.Stop()
	return s.Start()
}

func setCORS(w http.ResponseWriter) {
	h := w.Header()
	h.Set("Access-Control-Allow-Origin", "*")
	h.Set("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
	h.Set("Access-Control-Allow-Headers", "Authorization, Content-Type")
	h.Set("Access-Control-Max-Age", "600")
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func apiError(w http.ResponseWriter, code int, kind, msg string) {
	writeJSON(w, code, map[string]any{"error": map[string]any{"message": msg, "type": kind}})
}

func sameKey(got, want string) bool {
	a, b := sha256.Sum256([]byte(got)), sha256.Sum256([]byte(want))
	return subtle.ConstantTimeCompare(a[:], b[:]) == 1
}

// authorized checks the Bearer key. Without a key anything goes; the headers
// only; a key in the URL ends up in logs and is not accepted.
func (s *Server) authorized(r *http.Request) bool {
	want := s.key()
	if want == "" {
		return true
	}
	h := r.Header.Get("Authorization")
	if len(h) < 7 || !strings.EqualFold(h[:7], "bearer ") {
		return false
	}
	return sameKey(strings.TrimSpace(h[7:]), want)
}

func (s *Server) handler() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		setCORS(w)
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		path := r.URL.Path
		if r.Method == http.MethodGet && path == "/" {
			writeJSON(w, http.StatusOK, map[string]any{"info": InfoText, "documentation": "/docs", "backend": "tts-webui"})
			return
		}
		// Engines register here; they send no key, so a local program may (see registerAPI).
		if path == RegisterPath || strings.HasPrefix(path, RegisterPath+"/") {
			s.registerAPI(w, r)
			return
		}
		// The extension served its API docs without a key.
		public := path == "/docs" || path == "/openapi.json"
		if !public && !s.authorized(r) {
			w.Header().Set("WWW-Authenticate", "Bearer")
			apiError(w, http.StatusUnauthorized, "invalid_request_error", "invalid API key")
			return
		}
		switch {
		case r.Method == http.MethodPost && path == "/v1/audio/speech":
			s.speech(w, r)
		case r.Method == http.MethodPost && path == "/v1/audio/transcriptions":
			s.transcriptions(w, r)
		case r.Method == http.MethodGet && path == "/v1/audio/models":
			s.models(w, r)
		case r.Method == http.MethodGet && path == "/v1/models":
			s.openAIModels(w, r)
		case r.Method == http.MethodGet && strings.HasPrefix(path, "/v1/models/"):
			s.openAIModelByID(w, r)
		case r.Method == http.MethodGet && strings.HasPrefix(path, voicesPrefix):
			s.voices(w, r)
		default:
			s.toLegacy(w, r)
		}
	})
}

// legacyDown answers when the Python server cannot be reached. The lists stay
// valid (empty, so a client sees "no models yet"); anything else is a 502 that
// says what to start.
func (s *Server) legacyDown(w http.ResponseWriter, r *http.Request, _ error) {
	p := r.URL.Path
	if r.Method == http.MethodGet && p == "/v1/audio/models" {
		writeJSON(w, http.StatusOK, map[string]any{"models": []any{}})
		return
	}
	if r.Method == http.MethodGet && (p == "/v1/audio/voices" || strings.HasPrefix(p, "/v1/audio/voices/")) {
		writeJSON(w, http.StatusOK, map[string]any{"voices": []any{}})
		return
	}
	apiError(w, http.StatusBadGateway, "server_error",
		"this model is served by the Gradio host, which is not running: start Gradio, or use a model that runs in its own engine")
}
