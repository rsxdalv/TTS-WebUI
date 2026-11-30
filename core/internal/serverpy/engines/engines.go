// Package engines is the control API behind the Vite engine page: opening the
// page starts an installed own-venv engine and shows its own Gradio page (D27,
// D31). Opening is the one process start that a browser on port 3000 can
// cause, so it is limited to engines the catalog names and that are installed
// (extcatalog.Engine), and it only starts: the stop, the logs and the install
// stay on the token-only control API.
//
//	GET  /api/engines/           the installed engines (package, name, description)
//	POST /api/engines/{pkg}/open  start (or find) the engine, answer its state
//	GET  /api/engines/{pkg}       the state, for polling until "ready"
//
// The engine's page is served by the router at /{pkg}/ on the public port; the
// answer carries that port so the page can build the iframe address.
//
// Both routes take ?variant=: "gradio" (the Gradio engine, served at /{pkg}/) or
// "shim" (the same engine run without Gradio, served at /zero-gradio/shim/{pkg}/,
// see extprocs.VariantShim); they run beside each other. Without ?variant the
// engine's default is meant: the process of its ui_stage (extcatalog.UIStage).
// Open starts that one (a shim that fails to start falls back to Gradio, see
// extprocs.StartDefault), and the state is the one of the default process, or of
// the other one when only that runs.
package engines

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"net"
	"net/http"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/extcatalog"
	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/extprocs"
)

const (
	// Prefix is where the handler is mounted on the control API.
	Prefix      = "/api/engines/"
	tokenHeader = "X-TTS-Core-Token"
)

// Catalog is what the handler asks the extension catalog.
type Catalog interface {
	Engine(pkg string) (name string, err error)
	Engines() ([]extcatalog.InstalledEngine, error)
	// UIStage is the stage the engine starts on: classic, mirror, lite or custom.
	UIStage(pkg string) string
}

// Procs is what the handler asks the extension process manager.
type Procs interface {
	Start(ctx context.Context, pkg string, req extprocs.StartRequest) (extprocs.StartResult, error)
	StartDefault(ctx context.Context, pkg, stage string, req extprocs.StartRequest) (extprocs.StartResult, error)
	Fallback(pkg string) string
	List() []extprocs.Status
}

// Options configure a Handler.
type Options struct {
	Cat   Catalog
	Procs Procs
	Token string
	// PublicPort is the port the router listens on, where /{pkg}/ is served.
	PublicPort int
	// ProxyHost, when set, gives the address of the OpenAI TTS API listener ("" when
	// it does not run); an engine started here registers its model with it.
	ProxyHost func() string
}

// Answer is the JSON body of both routes.
type Answer struct {
	Package string `json:"package"`
	// Variant is "" for the Gradio engine, "shim" for the Gradio-free one: the process this answer is about.
	Variant string `json:"variant,omitempty"`
	Name    string `json:"name"`
	// State is "stopped" (never started or exited cleanly), "starting",
	// "ready", "failed" or "exited".
	State      extprocs.State `json:"state"`
	Error      string         `json:"error,omitempty"`
	PublicPort int            `json:"public_port"`
	// Path is where the router serves the engine's page, with a trailing slash.
	Path string `json:"path"`
	// UIStage is the stage the engine starts on (classic, mirror, lite, custom or bundled).
	UIStage string `json:"ui_stage"`
	// UIViews is what the extension supports and prefers (extcatalog.UIViews): the page offers the supported views and opens on the
	// first preferred one it can show. Absent when the catalog does not say (a test double).
	UIViews *extcatalog.UIViews `json:"ui_views,omitempty"`
	// Fallback is why the shim failed when the engine runs on Gradio in its place ("" otherwise).
	Fallback string `json:"fallback,omitempty"`
}

// Handler serves the two routes. Mount it at Prefix.
type Handler struct{ o Options }

// New returns a Handler.
func New(o Options) *Handler { return &Handler{o: o} }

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
	if ip := net.ParseIP(host); ip == nil || !ip.IsLoopback() || h.o.Token == "" {
		return false
	}
	got := sha256.Sum256([]byte(r.Header.Get(tokenHeader)))
	want := sha256.Sum256([]byte(h.o.Token))
	return subtle.ConstantTimeCompare(got[:], want[:]) == 1
}

// ServeHTTP implements http.Handler.
func (h *Handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if !h.authorized(r) {
		writeErr(w, http.StatusForbidden, "forbidden")
		return
	}
	rest, ok := strings.CutPrefix(r.URL.Path, Prefix)
	if !ok {
		writeErr(w, http.StatusNotFound, "not found")
		return
	}
	pkg, action, _ := strings.Cut(rest, "/")
	if pkg == "" && action == "" {
		if r.Method != http.MethodGet {
			w.Header().Set("Allow", http.MethodGet)
			writeErr(w, http.StatusMethodNotAllowed, "method not allowed")
			return
		}
		list, err := h.o.Cat.Engines()
		if err != nil {
			writeErr(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, list)
		return
	}
	var want string
	switch action {
	case "":
		want = http.MethodGet
	case "open":
		want = http.MethodPost
	default:
		writeErr(w, http.StatusNotFound, "not found")
		return
	}
	if r.Method != want {
		w.Header().Set("Allow", want)
		writeErr(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	if err := extprocs.ValidatePackage(pkg); err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	// No ?variant is the engine's default process; "gradio" and "shim" name one.
	raw := r.URL.Query().Get("variant")
	variant, err := extprocs.NormalizeVariant(raw)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	explicit := raw != ""
	name, err := h.o.Cat.Engine(pkg)
	if err != nil {
		code := http.StatusInternalServerError
		switch {
		case errors.Is(err, extcatalog.ErrNotEngine):
			code = http.StatusNotFound
		case errors.Is(err, extcatalog.ErrNotInstalled):
			code = http.StatusConflict
		}
		writeErr(w, code, err.Error())
		return
	}
	stage := h.o.Cat.UIStage(pkg)
	if action == "open" {
		req := extprocs.StartRequest{Variant: variant}
		if h.o.ProxyHost != nil {
			req.OpenAIProxyHost = h.o.ProxyHost()
		}
		var err error
		if explicit {
			_, err = h.o.Procs.Start(r.Context(), pkg, req)
		} else {
			_, err = h.o.Procs.StartDefault(r.Context(), pkg, stage, req)
		}
		if err != nil {
			writeErr(w, http.StatusInternalServerError, err.Error())
			return
		}
	}
	if explicit {
		st, found := h.statusOf(pkg, variant)
		writeJSON(w, http.StatusOK, h.answer(pkg, variant, name, stage, st, found))
		return
	}
	writeJSON(w, http.StatusOK, h.defaultAnswer(pkg, name, stage))
}

// statusOf is the process manager's row of one process of pkg, if it has one.
func (h *Handler) statusOf(pkg, variant string) (extprocs.Status, bool) {
	for _, st := range h.o.Procs.List() {
		if st.Package == pkg && st.Variant == variant {
			return st, true
		}
	}
	return extprocs.Status{}, false
}

func running(st extprocs.Status, ok bool) bool {
	return ok && (st.State == extprocs.StateStarting || st.State == extprocs.StateReady)
}

// defaultAnswer is the state of the engine without a named process. The default is the process of its stage (the
// Gradio engine after a shim fell back); when that one does not run and the other does, the answer is the other,
// so a page shows what is there. Else it is the default's own state (stopped, failed, exited).
func (h *Handler) defaultAnswer(pkg, name, stage string) Answer {
	def := extprocs.DefaultVariant(stage)
	if def == extprocs.VariantShim && h.o.Procs.Fallback(pkg) != "" {
		def = ""
	}
	other := extprocs.VariantShim
	if def == extprocs.VariantShim {
		other = ""
	}
	dst, dok := h.statusOf(pkg, def)
	ost, ook := h.statusOf(pkg, other)
	if !running(dst, dok) && running(ost, ook) {
		return h.answer(pkg, other, name, stage, ost, true)
	}
	return h.answer(pkg, def, name, stage, dst, dok)
}

func (h *Handler) answer(pkg, variant, name, stage string, st extprocs.Status, found bool) Answer {
	a := Answer{Package: pkg, Variant: variant, Name: name, State: "stopped", PublicPort: h.o.PublicPort, Path: extprocs.RoutePrefix(pkg, variant) + "/", UIStage: stage}
	if v, ok := h.o.Cat.(interface {
		UIViews(pkg string) extcatalog.UIViews
	}); ok {
		views := v.UIViews(pkg)
		a.UIViews = &views
	}
	if found {
		a.State, a.Error = st.State, st.Error
	}
	if variant == "" {
		a.Fallback = h.o.Procs.Fallback(pkg)
	}
	return a
}
