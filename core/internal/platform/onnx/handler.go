package onnx

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"mime"
	"net"
	"net/http"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/openai"
)

// Prefix is where the handler is mounted on the control API.
const Prefix = "/api/onnx/"

// Handler is the control API of the platform: loopback and the token header only
// (403 otherwise), like the openai platform's. The browser reaches it only
// through port 3000's routes (react_ui_backend/core_onnx.go, which also says
// which of them are privileged or local-only).
//
//	GET  /api/onnx/engines     the models (pinned and installed from the catalog), whether each can generate
//	POST /api/onnx/speech      text to audio, saved: {package, input, voice, speed, language, reference, reference_text, options}
//	POST /api/onnx/transcribe  audio to text: {package, audio (base64 WAV), options}
//	POST /api/onnx/process     audio to audio files: the same body
//	POST /api/onnx/analyze     audio to segments and labels: the same body
//	POST /api/onnx/punctuate   text to text: {package, input}
//	POST /api/onnx/install     install a catalog model on demand: {name}; streams progress
//	POST /api/onnx/uninstall   remove a model's files (pinned or installed from the catalog): {package}
//	POST /api/onnx/install-pinned  install a removed pinned model again: {package}; streams progress
//	POST /api/onnx/uninstall-runtime  remove the runtime (every engine), keep the models
//	POST /api/onnx/restore-runtime    install the removed runtime again (its engines, and the ones the models need); streams progress
//	GET  /api/onnx/catalog/... the live model catalog (CatalogServer): models, model, pin, files, facets, and POST refresh
//
// A request that is cancelled (the browser went away or pressed Cancel) kills
// the program, and nothing is saved.
type Handler struct {
	// Catalog answers CatalogPrefix; nil = the platform's own CatalogServer, made on
	// the first request (tests put a fake one here).
	Catalog     http.Handler
	catalogOnce sync.Once

	// busy is shared by install, uninstall, uninstall-runtime and restore-runtime
	// (409 while it is held). The Extensions page installs through extcatalog with
	// its own lock, which this one does not cover.
	busy  sync.Mutex
	p     *Platform
	token string
	logf  func(string, ...any)
	now   func() time.Time
}

// NewHandler returns the handler.
func NewHandler(p *Platform, token string, logf func(string, ...any)) *Handler {
	if logf == nil {
		logf = func(string, ...any) {}
	}
	return &Handler{p: p, token: token, logf: logf, now: time.Now}
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func writeErr(w http.ResponseWriter, code int, msg string) {
	writeJSON(w, code, map[string]string{"error": msg})
}

func (h *Handler) authorized(r *http.Request) bool {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	if ip := net.ParseIP(host); ip == nil || !ip.IsLoopback() || h.token == "" {
		return false
	}
	got := sha256.Sum256([]byte(r.Header.Get(openai.TokenHeader)))
	want := sha256.Sum256([]byte(h.token))
	return subtle.ConstantTimeCompare(got[:], want[:]) == 1
}

// Engine is one row of GET engines.
type Engine struct {
	Package    string `json:"package"`
	Name       string `json:"name"`
	Installed  bool   `json:"installed"`
	Voices     int    `json:"voices"`
	Language   string `json:"language"`
	License    string `json:"license"`
	PlatformOK bool   `json:"platform_ready"`
	Detail     string `json:"detail,omitempty"`
	// Kind and Engine say how it runs: the model kind and the sherpa-onnx release
	// it needs. User is a model installed from the catalog (it can be removed here).
	Kind   string `json:"kind"`
	Engine string `json:"engine"`
	User   bool   `json:"user"`
	// URL and SHA256 are the file a model installed from the catalog came from: the
	// searcher says "update available" when the catalog now lists another checksum for that URL.
	URL    string `json:"url,omitempty"`
	SHA256 string `json:"sha256,omitempty"`
	// Family is what the sidebar groups by: "kitten", "piper", another vits
	// collection, or the kind. Language is its language (a Piper voice: en_US).
	Family string `json:"family"`
	// Voice is the voice of a model installed from the catalog with its quality ("amy, low"), and
	// Precision its build ("" = the default, "int8"): the page picks them apart, a Piper voice has several.
	Voice     string `json:"voice,omitempty"`
	Precision string `json:"precision,omitempty"`
	// Size is the size of a model of a family that has sizes, with its version ("nano 0.8"): the
	// pinned Kitten nano and the micro and mini installed from the catalog are one family.
	Size string `json:"size,omitempty"`
	// BuildOf is the extension package of the Python model this is another build of ("" = none): the
	// sidebar puts the model in that entry.
	BuildOf string `json:"build_of,omitempty"`
	// Dir is the model's folder under platforms/onnx/models (Settings > Storage pairs it with its size on disk).
	Dir string `json:"dir"`
	// Shape is what it takes and gives (registry.go): which page and route run it.
	Shape Shape `json:"shape"`
	// InputRate is the sample rate the model listens at, when it says one.
	InputRate int `json:"input_rate,omitempty"`
	// What a run may send besides the usual: for speech, a reference clip (and its
	// words) and a language; for any shape, named options.
	Reference     bool     `json:"reference,omitempty"`
	ReferenceText bool     `json:"reference_text,omitempty"`
	Languages     []string `json:"languages,omitempty"`
	Options       []string `json:"options,omitempty"`
}

// Engines lists the pinned models and the ones installed from the catalog, and
// whether each can generate now (its engine is installed too). Names and groups
// are read from the archive name (title.go) on every listing, so models installed
// earlier get them without a reinstall.
func (p *Platform) Engines(ctx context.Context) []Engine {
	var out []Engine
	for _, m := range p.allModels() {
		st := p.engineReady(ctx, m.engine())
		es := p.EntryStatus(ctx, platform.Entry{Package: m.Package})
		k := registry[m.Kind]
		var from Archive
		if m.User {
			from = m.Archive
		}
		out = append(out, Engine{URL: from.URL, SHA256: from.SHA256, Shape: k.Shape, InputRate: k.InputRate, Reference: k.Reference, ReferenceText: k.ReferenceText, Languages: k.Languages, Options: k.Options,
			Package: m.Package, Name: m.Title, Installed: es.Installed && st.Ready, Voices: m.Voices,
			Language: m.Language, License: m.License, PlatformOK: st.Ready, Detail: st.Detail,
			Kind: m.Kind, Engine: m.engine(), User: m.User, Family: FamilyOf(m), Voice: voiceOf(m), Precision: precisionOf(m), Size: sizeOf(m), BuildOf: buildOf(m), Dir: m.Dir})
	}
	return out
}

func (p *Platform) allModels() []Model {
	return append(append([]Model(nil), p.pinned()...), p.UserModels()...)
}

// ServeHTTP implements http.Handler.
func (h *Handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if !h.authorized(r) {
		writeErr(w, http.StatusForbidden, "forbidden")
		return
	}
	if strings.HasPrefix(r.URL.Path, CatalogPrefix) {
		h.catalog().ServeHTTP(w, r)
		return
	}
	switch strings.TrimPrefix(r.URL.Path, Prefix) {
	case "engines":
		if r.Method != http.MethodGet {
			w.Header().Set("Allow", http.MethodGet)
			writeErr(w, http.StatusMethodNotAllowed, "method not allowed")
			return
		}
		writeJSON(w, http.StatusOK, h.p.Engines(r.Context()))
	case "speech":
		if r.Method != http.MethodPost {
			w.Header().Set("Allow", http.MethodPost)
			writeErr(w, http.StatusMethodNotAllowed, "method not allowed")
			return
		}
		h.speech(w, r)
	case "transcribe":
		if r.Method != http.MethodPost {
			w.Header().Set("Allow", http.MethodPost)
			writeErr(w, http.StatusMethodNotAllowed, "method not allowed")
			return
		}
		h.listen(w, r, ShapeTranscribe)
	case "process":
		if r.Method != http.MethodPost {
			w.Header().Set("Allow", http.MethodPost)
			writeErr(w, http.StatusMethodNotAllowed, "method not allowed")
			return
		}
		h.process(w, r)
	case "analyze":
		if r.Method != http.MethodPost {
			w.Header().Set("Allow", http.MethodPost)
			writeErr(w, http.StatusMethodNotAllowed, "method not allowed")
			return
		}
		h.listen(w, r, ShapeAnalyze)
	case "punctuate":
		if r.Method != http.MethodPost {
			w.Header().Set("Allow", http.MethodPost)
			writeErr(w, http.StatusMethodNotAllowed, "method not allowed")
			return
		}
		h.punctuate(w, r)
	case "install":
		if r.Method != http.MethodPost {
			w.Header().Set("Allow", http.MethodPost)
			writeErr(w, http.StatusMethodNotAllowed, "method not allowed")
			return
		}
		h.install(w, r)
	case "uninstall":
		if r.Method != http.MethodPost {
			w.Header().Set("Allow", http.MethodPost)
			writeErr(w, http.StatusMethodNotAllowed, "method not allowed")
			return
		}
		h.uninstall(w, r)
	case "install-pinned":
		if r.Method != http.MethodPost {
			w.Header().Set("Allow", http.MethodPost)
			writeErr(w, http.StatusMethodNotAllowed, "method not allowed")
			return
		}
		h.installPinned(w, r)
	case "uninstall-runtime":
		if r.Method != http.MethodPost {
			w.Header().Set("Allow", http.MethodPost)
			writeErr(w, http.StatusMethodNotAllowed, "method not allowed")
			return
		}
		h.uninstallRuntime(w, r)
	case "restore-runtime":
		if r.Method != http.MethodPost {
			w.Header().Set("Allow", http.MethodPost)
			writeErr(w, http.StatusMethodNotAllowed, "method not allowed")
			return
		}
		h.restoreRuntime(w, r)
	default:
		writeErr(w, http.StatusNotFound, "not found")
	}
}

// catalog is the handler of CatalogPrefix, with the prefix taken off (the catalog
// has its own routes at /models, /facets ...).
func (h *Handler) catalog() http.Handler {
	h.catalogOnce.Do(func() {
		if h.Catalog == nil {
			h.Catalog = h.p.CatalogServer().Handler()
		}
		h.Catalog = http.StripPrefix(strings.TrimSuffix(CatalogPrefix, "/"), h.Catalog)
	})
	return h.Catalog
}

// InstallRequest is the body of POST install, sent by the Onnx searcher page
// (/onnx-search). Only the name counts: the URL, size and sha256 come from the
// platform's own catalog (Spec). A URL that differs from the catalog's is
// refused; SHA256 and Size are accepted and ignored.
type InstallRequest struct {
	Name   string `json:"name"`
	URL    string `json:"url"`
	SHA256 string `json:"sha256"`
	Size   int64  `json:"size"`
}

// decodeJSON reads a POST body: application/json, at most 1 MB, no unknown
// fields. Anything else is answered with a 400 and false is returned.
func decodeJSON(w http.ResponseWriter, r *http.Request, v any) bool {
	if mt, _, err := mime.ParseMediaType(r.Header.Get("Content-Type")); err != nil || mt != "application/json" {
		writeErr(w, http.StatusBadRequest, "Content-Type must be application/json")
		return false
	}
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20))
	dec.DisallowUnknownFields()
	if err := dec.Decode(v); err != nil {
		writeErr(w, http.StatusBadRequest, "bad JSON body")
		return false
	}
	return true
}

// install streams one JSON object per line: {"line": "..."} for the progress and
// a last {"done": true, "ok": bool, "package": "..."}. A request that cannot be
// installed is refused with a 400 before anything streams; a request that is
// cancelled (the browser went away) stops the download and leaves nothing half
// installed.
func (h *Handler) install(w http.ResponseWriter, r *http.Request) {
	var in InstallRequest
	if !decodeJSON(w, r, &in) {
		return
	}
	spec, err := h.p.Spec(r.Context(), in.Name)
	if err == nil && in.URL != "" && in.URL != spec.URL {
		err = invalidf("%s is not downloaded from that place", in.Name)
	}
	if err == nil {
		err = h.p.CheckModel(spec)
	}
	if err != nil {
		writeErr(w, http.StatusBadRequest, strings.TrimPrefix(err.Error(), ErrInvalid.Error()+": "))
		return
	}
	if !h.busy.TryLock() {
		writeErr(w, http.StatusConflict, "another model is being installed: wait for it")
		return
	}
	defer h.busy.Unlock()
	w.Header().Set("Content-Type", "application/x-ndjson")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	flusher, _ := w.(http.Flusher)
	enc := json.NewEncoder(w)
	send := func(v any) {
		_ = enc.Encode(v)
		if flusher != nil {
			flusher.Flush()
		}
	}
	m, ok := h.p.InstallModel(r.Context(), spec, func(line string) {
		h.logf("onnx install %s: %s", in.Name, line)
		send(map[string]string{"line": line})
	})
	send(map[string]any{"done": true, "ok": ok, "package": m.Package})
}

// uninstall removes one model's files, a pinned one or one installed from the catalog; the runtime
// and the other engines stay. An unknown package is a 404.
func (h *Handler) uninstall(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Package string `json:"package"`
	}
	if !decodeJSON(w, r, &in) {
		return
	}
	m, ok := h.p.model(in.Package)
	if !ok {
		writeErr(w, http.StatusNotFound, in.Package+" is not installed")
		return
	}
	if !h.busy.TryLock() {
		writeErr(w, http.StatusConflict, "a model is being installed: wait for it")
		return
	}
	defer h.busy.Unlock()
	var last string
	if !h.p.Remove(r.Context(), platform.Entry{Package: m.Package}, func(l string) { last = l }) {
		writeErr(w, http.StatusInternalServerError, last)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"package": m.Package, "removed": "true"})
}

// installPinned installs a pinned model's files again after its folder was removed: {package}. It
// streams like install. It needs the runtime installed, and refuses a model that is already on disk
// or one that is not pinned (409 and 400).
func (h *Handler) installPinned(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Package string `json:"package"`
	}
	if !decodeJSON(w, r, &in) {
		return
	}
	m, ok := h.p.model(in.Package)
	if !ok || m.User {
		writeErr(w, http.StatusBadRequest, in.Package+" is not a pinned model")
		return
	}
	if _, err := os.Stat(h.p.ModelDir(m)); err == nil {
		writeErr(w, http.StatusConflict, m.Title+" is already installed")
		return
	}
	if !h.p.Status(r.Context()).Ready {
		writeErr(w, http.StatusConflict, "the onnx runtime is not installed: install it on the Extensions page first")
		return
	}
	if !h.busy.TryLock() {
		writeErr(w, http.StatusConflict, "another model or the runtime is being installed: wait for it")
		return
	}
	defer h.busy.Unlock()
	w.Header().Set("Content-Type", "application/x-ndjson")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	flusher, _ := w.(http.Flusher)
	enc := json.NewEncoder(w)
	send := func(v any) {
		_ = enc.Encode(v)
		if flusher != nil {
			flusher.Flush()
		}
	}
	ok = h.p.Create(r.Context(), platform.Entry{Package: m.Package, Name: m.Title}, func(line string) {
		h.logf("onnx install pinned %s: %s", m.Package, line)
		send(map[string]string{"line": line})
	})
	send(map[string]any{"done": true, "ok": ok, "package": m.Package})
}

// uninstallRuntime removes the runtime and keeps the models (they cannot generate until it is installed again).
// It waits for no install: a download in progress refuses it. It answers
// {"removed": true}, or 404 when there is no runtime.
func (h *Handler) uninstallRuntime(w http.ResponseWriter, r *http.Request) {
	if !h.busy.TryLock() {
		writeErr(w, http.StatusConflict, "a model is being installed: wait for it")
		return
	}
	defer h.busy.Unlock()
	var last string
	switch err := h.p.RemoveRuntime(r.Context(), func(l string) { last = l }); {
	case errors.Is(err, ErrNoRuntime):
		writeErr(w, http.StatusNotFound, err.Error())
	case err != nil:
		h.logf("onnx: removing the runtime: %v", err)
		writeErr(w, http.StatusInternalServerError, err.Error())
	default:
		h.logf("onnx: %s", last)
		writeJSON(w, http.StatusOK, map[string]any{"removed": true})
	}
}

// restoreRuntime streams one JSON object per line like install: {"line": "..."} and a last {"done": true, "ok": bool}.
// With nothing to restore it answers 404 before anything streams.
func (h *Handler) restoreRuntime(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.p.RemovedRuntime(); !ok {
		writeErr(w, http.StatusNotFound, ErrNothingToRestore.Error())
		return
	}
	if !h.busy.TryLock() {
		writeErr(w, http.StatusConflict, "another model or the runtime is being installed: wait for it")
		return
	}
	defer h.busy.Unlock()
	w.Header().Set("Content-Type", "application/x-ndjson")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	flusher, _ := w.(http.Flusher)
	enc := json.NewEncoder(w)
	send := func(v any) {
		_ = enc.Encode(v)
		if flusher != nil {
			flusher.Flush()
		}
	}
	err := h.p.RestoreRuntime(r.Context(), func(line string) {
		h.logf("onnx restore: %s", line)
		send(map[string]string{"line": line})
	})
	if err != nil {
		h.logf("onnx restore: %v", err)
		send(map[string]string{"line": "Failed: " + err.Error()})
	}
	send(map[string]any{"done": true, "ok": err == nil})
}

func voiceName(v int) string { return "voice " + strconv.Itoa(v) }
