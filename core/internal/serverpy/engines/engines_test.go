package engines

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/extcatalog"
	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/extprocs"
)

type fakeCat map[string]error // pkg -> error; absent = unknown engine

func (c fakeCat) Engines() ([]extcatalog.InstalledEngine, error) {
	var out []extcatalog.InstalledEngine
	for p, err := range c {
		if err == nil {
			out = append(out, extcatalog.InstalledEngine{Package: p})
		}
	}
	return out, nil
}

func (c fakeCat) Engine(pkg string) (string, error) {
	err, ok := c[pkg]
	if !ok {
		return "", fmt.Errorf("%w: %q", extcatalog.ErrNotEngine, pkg)
	}
	return "Name of " + pkg, err
}

// stagedCat is a fakeCat whose engines start on one stage.
type stagedCat struct {
	fakeCat
	stage string
}

func (c stagedCat) UIStage(string) string { return c.stage }

func (c fakeCat) UIStage(string) string { return "classic" }

type fakeProcs struct {
	started  []string
	variants []string // the variant of each start, in order
	defaults []string // the stage of each default start
	state    extprocs.State
	variant  string            // of the one process the fake knows
	more     []extprocs.Status // other processes of the package
	fallback string
}

func (p *fakeProcs) StartDefault(ctx context.Context, pkg, stage string, req extprocs.StartRequest) (extprocs.StartResult, error) {
	p.defaults = append(p.defaults, stage)
	req.Variant = extprocs.DefaultVariant(stage)
	if req.Variant == extprocs.VariantShim && p.fallback != "" {
		req.Variant = ""
	}
	res, err := p.Start(ctx, pkg, req)
	res.Variant = req.Variant
	return res, err
}

func (p *fakeProcs) Fallback(string) string { return p.fallback }

func (p *fakeProcs) Start(_ context.Context, pkg string, req extprocs.StartRequest) (extprocs.StartResult, error) {
	v, err := extprocs.NormalizeVariant(req.Variant)
	if err != nil {
		return extprocs.StartResult{}, err
	}
	p.started = append(p.started, pkg)
	p.variants = append(p.variants, v)
	p.variant = v
	p.state = extprocs.StateStarting
	return extprocs.StartResult{Port: 9999, Pid: 1}, nil
}

func (p *fakeProcs) List() []extprocs.Status {
	out := append([]extprocs.Status{}, p.more...)
	if p.state != "" {
		out = append(out, extprocs.Status{Package: "tts_webui_extension.piper_tts", Variant: p.variant, State: p.state})
	}
	return out
}

func do(h http.Handler, method, path, token string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, path, strings.NewReader(""))
	r.RemoteAddr = "127.0.0.1:5555"
	if token != "" {
		r.Header.Set(tokenHeader, token)
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

const piper = "tts_webui_extension.piper_tts"

func newH(cat fakeCat, p *fakeProcs) *Handler {
	return New(Options{Cat: cat, Procs: p, Token: "tok", PublicPort: 7770})
}

func TestOpenStartsInstalledEngine(t *testing.T) {
	p := &fakeProcs{}
	h := newH(fakeCat{piper: nil}, p)
	w := do(h, "POST", Prefix+piper+"/open", "tok")
	if w.Code != 200 {
		t.Fatalf("status %d: %s", w.Code, w.Body)
	}
	var a Answer
	if err := json.Unmarshal(w.Body.Bytes(), &a); err != nil {
		t.Fatal(err)
	}
	if a.State != extprocs.StateStarting || a.PublicPort != 7770 || a.Path != "/"+piper+"/" || a.Name == "" {
		t.Fatalf("answer %+v", a)
	}
	if len(p.started) != 1 || p.started[0] != piper {
		t.Fatalf("started %v", p.started)
	}
	// GET never starts anything and reports the state.
	p.state = extprocs.StateReady
	w = do(h, "GET", Prefix+piper, "tok")
	_ = json.Unmarshal(w.Body.Bytes(), &a)
	if w.Code != 200 || a.State != extprocs.StateReady || len(p.started) != 1 {
		t.Fatalf("get: %d %+v started %v", w.Code, a, p.started)
	}
}

func TestStoppedWhenNeverStarted(t *testing.T) {
	h := newH(fakeCat{piper: nil}, &fakeProcs{})
	w := do(h, "GET", Prefix+piper, "tok")
	var a Answer
	_ = json.Unmarshal(w.Body.Bytes(), &a)
	if a.State != "stopped" {
		t.Fatalf("state %q", a.State)
	}
}

func TestRefusals(t *testing.T) {
	p := &fakeProcs{}
	h := newH(fakeCat{piper: nil, "half": extcatalog.ErrNotInstalled}, p)
	cases := []struct {
		name, method, path, token string
		want                      int
	}{
		{"no token", "POST", Prefix + piper + "/open", "", 403},
		{"wrong token", "POST", Prefix + piper + "/open", "x", 403},
		{"unknown name", "POST", Prefix + "nope/open", "tok", 404},
		{"not installed", "POST", Prefix + "half/open", "tok", 409},
		{"bad name", "POST", Prefix + "a..b/open", "tok", 400},
		{"get with open", "GET", Prefix + piper + "/open", "tok", 405},
		{"post without action", "POST", Prefix + piper, "tok", 405},
		{"other action", "POST", Prefix + piper + "/stop", "tok", 404},
	}
	for _, c := range cases {
		if w := do(h, c.method, c.path, c.token); w.Code != c.want {
			t.Errorf("%s: status %d, want %d (%s)", c.name, w.Code, c.want, w.Body)
		}
	}
	if len(p.started) != 0 {
		t.Fatalf("a refused request started %v", p.started)
	}
}

func TestNonLoopbackRefused(t *testing.T) {
	h := newH(fakeCat{piper: nil}, &fakeProcs{})
	r := httptest.NewRequest("POST", Prefix+piper+"/open", nil)
	r.RemoteAddr = "192.168.1.5:1"
	r.Header.Set(tokenHeader, "tok")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != 403 {
		t.Fatalf("status %d", w.Code)
	}
}

func TestListNeedsTheToken(t *testing.T) {
	h := newH(fakeCat{piper: nil, "half": extcatalog.ErrNotInstalled}, &fakeProcs{})
	if w := do(h, "GET", Prefix, ""); w.Code != 403 {
		t.Fatalf("no token: %d", w.Code)
	}
	w := do(h, "GET", Prefix, "tok")
	var list []extcatalog.InstalledEngine
	if err := json.Unmarshal(w.Body.Bytes(), &list); err != nil || w.Code != 200 || len(list) != 1 || list[0].Package != piper {
		t.Fatalf("%d %v %s", w.Code, err, w.Body)
	}
	if w := do(h, "POST", Prefix, "tok"); w.Code != 405 {
		t.Fatalf("post: %d", w.Code)
	}
}

func TestShimVariantStartsItsOwnProcessAndAnswersItsOwnPath(t *testing.T) {
	p := &fakeProcs{}
	h := newH(fakeCat{piper: nil}, p)
	w := do(h, "POST", Prefix+piper+"/open?variant=shim", "tok")
	var a Answer
	if err := json.Unmarshal(w.Body.Bytes(), &a); err != nil || w.Code != 200 {
		t.Fatalf("status %d: %s", w.Code, w.Body)
	}
	if a.Variant != "shim" || a.Path != "/zero-gradio/shim/"+piper+"/" || a.State != extprocs.StateStarting {
		t.Fatalf("answer %+v", a)
	}
	if len(p.variants) != 1 || p.variants[0] != "shim" {
		t.Fatalf("started variants %v", p.variants)
	}
	// the Gradio engine of the same package is a different process: it never ran
	var g, sh Answer // fresh values: Unmarshal keeps what an omitted field had before
	w = do(h, "GET", Prefix+piper+"?variant=gradio", "tok")
	_ = json.Unmarshal(w.Body.Bytes(), &g)
	if g.State != "stopped" || g.Variant != "" || g.Path != "/"+piper+"/" {
		t.Fatalf("Gradio engine answer %+v", g)
	}
	w = do(h, "GET", Prefix+piper+"?variant=shim", "tok")
	_ = json.Unmarshal(w.Body.Bytes(), &sh)
	if sh.State != extprocs.StateStarting || sh.Variant != "shim" {
		t.Fatalf("shim answer %+v", sh)
	}
}

func TestBadVariantStartsNothing(t *testing.T) {
	p := &fakeProcs{}
	h := newH(fakeCat{piper: nil}, p)
	for _, path := range []string{Prefix + piper + "/open?variant=nope", Prefix + piper + "?variant=%2e%2e"} {
		method := "GET"
		if strings.HasSuffix(path, "nope") {
			method = "POST"
		}
		if w := do(h, method, path, "tok"); w.Code != 400 {
			t.Errorf("%s %s = %d (%s)", method, path, w.Code, w.Body)
		}
	}
	if len(p.started) != 0 {
		t.Fatalf("started %v", p.started)
	}
}

// ui_stage: with no ?variant the engine's default process is meant.

func answerOf(t *testing.T, w *httptest.ResponseRecorder) Answer {
	t.Helper()
	var a Answer
	if w.Code != 200 {
		t.Fatalf("status %d: %s", w.Code, w.Body)
	}
	if err := json.Unmarshal(w.Body.Bytes(), &a); err != nil {
		t.Fatal(err)
	}
	return a
}

func TestOpenWithoutVariantStartsTheProcessOfTheStage(t *testing.T) {
	for stage, want := range map[string]string{"classic": "", "mirror": "", "lite": "shim", "custom": "shim"} {
		p := &fakeProcs{}
		h := New(Options{Cat: stagedCat{fakeCat{piper: nil}, stage}, Procs: p, Token: "tok", PublicPort: 7770})
		a := answerOf(t, do(h, "POST", Prefix+piper+"/open", "tok"))
		if a.Variant != want || a.UIStage != stage {
			t.Errorf("%s: answer %+v", stage, a)
		}
		if len(p.variants) != 1 || p.variants[0] != want || len(p.defaults) != 1 || p.defaults[0] != stage {
			t.Errorf("%s: started %v by default %v", stage, p.variants, p.defaults)
		}
		if wantPath := extprocs.RoutePrefix(piper, want) + "/"; a.Path != wantPath {
			t.Errorf("%s: path %q, want %q", stage, a.Path, wantPath)
		}
	}
}

func TestNamedVariantStartsThatOneWhateverTheStage(t *testing.T) {
	p := &fakeProcs{}
	h := New(Options{Cat: stagedCat{fakeCat{piper: nil}, "lite"}, Procs: p, Token: "tok", PublicPort: 7770})
	a := answerOf(t, do(h, "POST", Prefix+piper+"/open?variant=gradio", "tok"))
	if a.Variant != "" || a.Path != "/"+piper+"/" || a.UIStage != "lite" {
		t.Fatalf("answer %+v", a)
	}
	if len(p.defaults) != 0 || len(p.variants) != 1 || p.variants[0] != "" {
		t.Fatalf("a named variant is not a default start: %v / %v", p.variants, p.defaults)
	}
	// and the explicit GETs keep naming their process
	if a = answerOf(t, do(h, "GET", Prefix+piper+"?variant=shim", "tok")); a.Variant != "shim" || a.State != "stopped" {
		t.Fatalf("shim answer %+v", a)
	}
}

func TestStateWithoutVariantShowsWhatRuns(t *testing.T) {
	// a lite engine whose shim is not running but whose Gradio engine is: the page sees the one that runs
	p := &fakeProcs{more: []extprocs.Status{{Package: piper, Variant: "", State: extprocs.StateReady}}}
	h := New(Options{Cat: stagedCat{fakeCat{piper: nil}, "lite"}, Procs: p, Token: "tok", PublicPort: 7770})
	if a := answerOf(t, do(h, "GET", Prefix+piper, "tok")); a.Variant != "" || a.State != extprocs.StateReady {
		t.Fatalf("answer %+v", a)
	}
	// the default one wins when it runs too
	p.state, p.variant = extprocs.StateStarting, "shim"
	if a := answerOf(t, do(h, "GET", Prefix+piper, "tok")); a.Variant != "shim" || a.State != extprocs.StateStarting {
		t.Fatalf("answer %+v", a)
	}
	// nothing runs: the default's own state
	p.state, p.more = "", nil
	if a := answerOf(t, do(h, "GET", Prefix+piper, "tok")); a.Variant != "shim" || a.State != "stopped" {
		t.Fatalf("answer %+v", a)
	}
}

func TestFallbackMakesGradioTheDefaultAndIsReported(t *testing.T) {
	p := &fakeProcs{fallback: "gradio shim has no 'Timer'", state: extprocs.StateStarting}
	h := New(Options{Cat: stagedCat{fakeCat{piper: nil}, "lite"}, Procs: p, Token: "tok", PublicPort: 7770})
	a := answerOf(t, do(h, "POST", Prefix+piper+"/open", "tok"))
	if a.Variant != "" || a.Fallback != "gradio shim has no 'Timer'" || a.UIStage != "lite" || a.Path != "/"+piper+"/" {
		t.Fatalf("answer %+v", a)
	}
	if len(p.variants) != 1 || p.variants[0] != "" {
		t.Fatalf("started %v", p.variants)
	}
	// the shim's own answer does not carry it
	if a = answerOf(t, do(h, "GET", Prefix+piper+"?variant=shim", "tok")); a.Fallback != "" {
		t.Fatalf("shim answer %+v", a)
	}
}

// viewCat is a catalog that also says which views an engine supports and prefers (extcatalog.Store does).
type viewCat struct{ fakeCat }

func (viewCat) UIViews(string) extcatalog.UIViews {
	return extcatalog.UIViews{Supported: []string{"classic", "mirror", "lite", "bundled"}, Preferred: []string{"classic", "bundled"}}
}

func TestTheAnswerCarriesTheViewsTheCatalogSays(t *testing.T) {
	h := New(Options{Cat: viewCat{fakeCat{piper: nil}}, Procs: &fakeProcs{}, Token: "tok", PublicPort: 7770})
	a := answerOf(t, do(h, "GET", Prefix+piper, "tok"))
	if a.UIViews == nil || !reflect.DeepEqual(a.UIViews.Supported, []string{"classic", "mirror", "lite", "bundled"}) || !reflect.DeepEqual(a.UIViews.Preferred, []string{"classic", "bundled"}) {
		t.Fatalf("views: %+v", a.UIViews)
	}
	// a catalog that does not say leaves the field out
	h = New(Options{Cat: fakeCat{piper: nil}, Procs: &fakeProcs{}, Token: "tok", PublicPort: 7770})
	if a := answerOf(t, do(h, "GET", Prefix+piper, "tok")); a.UIViews != nil {
		t.Errorf("views without a source: %+v", a.UIViews)
	}
}
