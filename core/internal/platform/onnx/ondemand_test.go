package onnx

import (
	"bufio"
	"context"
	"encoding/json"
	"maps"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

func TestNeedFor(t *testing.T) {
	for name, want := range map[string]struct {
		kind, engine string
		runnable     bool
	}{
		"kitten-micro-en-v0_8.tar.bz2":          {"kitten", "v1.13.8", true},
		"kitten-nano-en-v0_8-fp32.tar.bz2":      {"kitten", "v1.13.8", true},
		"vits-piper-en_US-amy-low.tar.bz2":      {"vits", "v1.13.8", true},
		"vits-piper-en_US-amy-low-int8.tar.bz2": {"vits", "v1.13.8", true},
		"vits-piper-en_US-amy-low-fp16.tar.bz2": {"vits", "v1.13.8", true},
		"kitten-nano-en-v0_1-fp16.tar.bz2":      {"kitten", "v1.13.8", true},
		"kokoro-int8-multi-lang-v1_1.tar.bz2":   {"kokoro", "v1.13.8", true},
		"matcha-icefall-en_US-ljspeech.tar.bz2": {"matcha", "v1.13.8", true},
		"vits-mms-spa.tar.bz2":                  {"vits", "v1.13.8", true},
		"vits-coqui-uk-mai.tar.bz2":             {"vits", "v1.13.8", true},
	} {
		n := NeedFor(name)
		if n.Kind != want.kind || n.Engine != want.engine || n.Runnable != want.runnable || (!n.Runnable && n.Reason == "") {
			t.Errorf("%s: %+v, want %+v", name, n, want)
		}
	}
}

func TestAnnotate(t *testing.T) {
	e := modelcatalog.ParseName("vits-piper-en_US-amy-low.tar.bz2")
	e.Origin, e.Task = "sherpa-onnx", modelcatalog.TaskTTS
	Annotate(&e)
	if e.Package != "onnx:vits-piper-en_US-amy-low" || e.Engine != "sherpa-onnx v1.13.8" || !e.Runnable {
		t.Errorf("%+v", e)
	}
	stt := modelcatalog.Entry{Origin: "sherpa-onnx", Task: modelcatalog.TaskSTT, Name: "x.tar.bz2"}
	Annotate(&stt)
	hf := modelcatalog.Entry{Origin: "huggingface", Task: modelcatalog.TaskTTS, Name: "a/b"}
	Annotate(&hf)
	if stt.Runnable || stt.RunNote == "" || hf.Runnable || hf.RunNote == "" || stt.Package != "" {
		t.Errorf("not runnable, with a reason: %+v %+v", stt, hf)
	}
}

// onDemand is a platform with nothing installed and a fake release server that
// serves a runtime (also as "v2.0.3") and two catalog models.
type onDemand struct {
	p       *Platform
	srv     *httptest.Server
	piper   []byte
	micro   []byte
	two     []byte
	argFile string
}

func newOnDemand(t *testing.T) *onDemand {
	t.Helper()
	d := &onDemand{}
	rt := archive("rt", map[string]string{"bin/sherpa-onnx-offline-tts.exe": "x", "bin/sherpa-onnx-offline-tts": "x"})
	rt2 := archive("rt", map[string]string{"bin/sherpa-onnx-offline-tts.exe": "y", "bin/sherpa-onnx-offline-tts": "y"})
	d.piper = archive("m", map[string]string{"en_US-amy-low.onnx": "m", "tokens.txt": "t", "espeak-ng-data/en_dict": "d", "MODEL_CARD": "c"})
	d.micro = archive("m", map[string]string{"model.onnx": "m", "voices.bin": "v", "tokens.txt": "t", "espeak-ng-data/en_dict": "d"})
	d.two = archive("m", map[string]string{"a.onnx": "m", "b.onnx": "m", "tokens.txt": "t"})
	files := map[string][]byte{
		"/rt": rt, "/rt2": rt2,
		"/tts-models/vits-piper-en_US-amy-low.tar.bz2":    d.piper,
		"/tts-models/kitten-micro-en-v0_8.tar.bz2":        d.micro,
		"/tts-models/vits-piper-de_DE-two-medium.tar.bz2": d.two,
	}
	d.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if b, ok := files[r.URL.Path]; ok {
			_, _ = w.Write(b)
			return
		}
		http.NotFound(w, r)
	}))
	t.Cleanup(d.srv.Close)
	exe, _ := os.Executable()
	t.Setenv("ONNX_FAKE", "1")
	d.argFile = filepath.Join(t.TempDir(), "args.txt")
	t.Setenv("ONNX_ARGS_FILE", d.argFile)
	root, _ := paths.New(t.TempDir())
	d.p = New(Options{Root: root,
		Runtime:       &Archive{URL: d.srv.URL + "/rt", SHA256: sum(rt)},
		Engines:       map[string]Archive{"v2.0.3": {URL: d.srv.URL + "/rt2", SHA256: sum(rt2)}},
		ModelPrefixes: []string{d.srv.URL + "/tts-models/"},
		Models:        []Model{},
		Program:       []string{exe},
		// the fake release server stands in for the catalog
		Lookup: func(_ context.Context, name string) (ModelSpec, error) {
			if b, ok := files["/tts-models/"+name]; ok {
				return d.spec(name, b), nil
			}
			return ModelSpec{}, invalidf("%q is not in the model catalog", name)
		}})
	return d
}

func (d *onDemand) spec(name string, body []byte) ModelSpec {
	return ModelSpec{Name: name, URL: d.srv.URL + "/tts-models/" + name, SHA256: sum(body), Size: int64(len(body))}
}

func TestInstallModelOnDemandInstallsEngineAndRuns(t *testing.T) {
	d := newOnDemand(t)
	ctx := context.Background()
	if d.p.Status(ctx).Ready {
		t.Fatal("the platform is not installed yet")
	}
	emit, log := collect()
	m, ok := d.p.InstallModel(ctx, d.spec("vits-piper-en_US-amy-low.tar.bz2", d.piper), emit)
	if !ok {
		t.Fatalf("install failed: %v", *log)
	}
	if !strings.Contains(strings.Join(*log, "\n"), "installing it first") || !d.p.Status(ctx).Ready {
		t.Errorf("the engine is installed on demand: %v", *log)
	}
	if m.Package != "onnx:vits-piper-en_US-amy-low" || !m.User || m.Kind != "vits" || m.Engine != "v1.13.8" {
		t.Errorf("model: %+v", m)
	}
	if !maps.Equal(m.Layout, Layout{RoleModel: "en_US-amy-low.onnx", RoleTokens: "tokens.txt", RoleDataDir: "espeak-ng-data"}) {
		t.Errorf("the files are found in the archive: %+v", m.Layout)
	}

	// it is known without any pin or catalog entry, also to a new Platform on the same folder
	p2 := New(Options{Root: d.p.root, Models: []Model{}, Program: d.p.program})
	if es := p2.EntryStatus(ctx, platform.Entry{Package: m.Package}); !es.Installed {
		t.Fatalf("a restart forgets nothing: %+v", es)
	}
	var found bool
	for _, e := range p2.Engines(ctx) {
		if e.Package == m.Package {
			found = e.Installed && e.User && e.Engine == "v1.13.8" && e.Kind == "vits" && e.Voices == 0
		}
	}
	if !found {
		t.Errorf("engines: %+v", p2.Engines(ctx))
	}

	// generating uses the vits options and the speed through the vits length scale
	if _, err := p2.Generate(ctx, Request{Package: m.Package, Text: "hello", Voice: 3, Speed: 2}); err != nil {
		t.Fatal(err)
	}
	b, _ := os.ReadFile(d.argFile)
	args := string(b)
	for _, want := range []string{"--vits-model=", "en_US-amy-low.onnx", "--vits-tokens=", "--vits-data-dir=", "--vits-length-scale=0.5", "--sid=3"} {
		if !strings.Contains(args, want) {
			t.Errorf("runtime called without %s:\n%s", want, args)
		}
	}
	if strings.Contains(args, "kitten") || strings.Contains(args, "--vits-lexicon") {
		t.Errorf("only this kind's options:\n%s", args)
	}
}

func TestInstallKittenMicroUsesItsOwnFileNames(t *testing.T) {
	d := newOnDemand(t)
	emit, log := collect()
	m, ok := d.p.InstallModel(context.Background(), d.spec("kitten-micro-en-v0_8.tar.bz2", d.micro), emit)
	if !ok || m.Layout[RoleModel] != "model.onnx" || m.Voices != 8 {
		t.Fatalf("%+v %v", m, *log)
	}
	if _, err := d.p.Generate(context.Background(), Request{Package: m.Package, Text: "hi", Speed: 1}); err != nil {
		t.Fatal(err)
	}
	b, _ := os.ReadFile(d.argFile)
	if !strings.Contains(string(b), "model.onnx") || strings.Contains(string(b), "model.int8.onnx") || !strings.Contains(string(b), "--kitten-length-scale=1") {
		t.Errorf("the pinned nano's file name must not leak into micro:\n%s", b)
	}
}

func TestInstallModelRefusals(t *testing.T) {
	d := newOnDemand(t)
	good := d.spec("vits-piper-en_US-amy-low.tar.bz2", d.piper)
	for name, mod := range map[string]func(*ModelSpec){
		"no checksum":      func(s *ModelSpec) { s.SHA256 = "" },
		"short checksum":   func(s *ModelSpec) { s.SHA256 = "abc" },
		"another host":     func(s *ModelSpec) { s.URL = "https://example.com/tts-models/" + s.Name },
		"another file":     func(s *ModelSpec) { s.URL = d.srv.URL + "/tts-models/other.tar.bz2" },
		"path in the name": func(s *ModelSpec) { s.Name = "../vits-piper-en_US-amy-low.tar.bz2" },
		"not an archive":   func(s *ModelSpec) { s.Name = "model.onnx" },
		"too large":        func(s *ModelSpec) { s.Size = 2<<30 + 1 },
		"kind not wired":   func(s *ModelSpec) { s.Name = "unknown-model-en.tar.bz2"; s.URL = d.srv.URL + "/tts-models/" + s.Name },
	} {
		s := good
		mod(&s)
		if err := d.p.CheckModel(s); err == nil || !strings.Contains(err.Error(), ErrInvalid.Error()) {
			t.Errorf("%s must be refused as invalid: %v", name, err)
		}
	}
	// the pinned model is installed on the Extensions page, not twice
	d.p.models = []Model{{Package: "tts.pinned", Archive: Archive{URL: good.URL}}}
	if err := d.p.CheckModel(good); err == nil || !strings.Contains(err.Error(), "pinned") {
		t.Errorf("a pinned model must not be installed a second time: %v", err)
	}
	d.p.models = []Model{}
	if err := d.p.CheckModel(good); err != nil {
		t.Errorf("the good one: %v", err)
	}
}

func TestInstallModelBadArchiveLeavesNothing(t *testing.T) {
	d := newOnDemand(t)
	emit, log := collect()
	if _, ok := d.p.InstallModel(context.Background(), d.spec("vits-piper-de_DE-two-medium.tar.bz2", d.two), emit); ok {
		t.Fatal("two .onnx files: which is the model is not known")
	}
	if !strings.Contains(strings.Join(*log, "\n"), "2 .onnx files") {
		t.Errorf("the reason is said: %v", *log)
	}
	if len(d.p.UserModels()) != 0 {
		t.Error("nothing is listed")
	}
	if ents, _ := os.ReadDir(d.p.ModelsDir()); len(ents) != 0 {
		t.Errorf("a failed install leaves no folder: %v", ents)
	}
	// a wrong checksum leaves nothing either
	bad := d.spec("vits-piper-en_US-amy-low.tar.bz2", d.piper)
	bad.SHA256 = strings.Repeat("0", 64)
	if _, ok := d.p.InstallModel(context.Background(), bad, emit); ok {
		t.Fatal("a checksum that does not match")
	}
	if ents, _ := os.ReadDir(d.p.ModelsDir()); len(ents) != 0 {
		t.Errorf("a failed install leaves no folder: %v", ents)
	}
}

// Several engines side by side: a model that names another engine runs on that
// one, and says so when it is not installed.
func TestSecondEngineSideBySide(t *testing.T) {
	d := newOnDemand(t)
	ctx := context.Background()
	emit, _ := collect()
	if err := d.p.Install(ctx, emit); err != nil {
		t.Fatal(err)
	}
	// a model on engine v2.0.3 (no kind lists it yet: made by hand, like a pin of a future one)
	md := archive("m", map[string]string{"model.int8.onnx": "m", "voices.bin": "v", "tokens.txt": "t", "espeak-ng-data/en_dict": "d"})
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { _, _ = w.Write(md) }))
	defer srv.Close()
	p := New(Options{Root: d.p.root, Runtime: d.p.runtime, Engines: d.p.engines, Program: d.p.program,
		Models: []Model{{Package: "tts.v2", Dir: "v2", Title: "On v2", Kind: "kitten", Engine: "v2.0.3", Voices: 2,
			Archive: Archive{URL: srv.URL, SHA256: sum(md)}, Files: []string{"model.int8.onnx"}}}})
	if !p.Create(ctx, platform.Entry{Package: "tts.v2"}, emit) {
		t.Fatal("create")
	}
	if _, err := p.Generate(ctx, Request{Package: "tts.v2", Text: "hi"}); err == nil || !strings.Contains(err.Error(), "sherpa-onnx v2.0.3 is not installed") {
		t.Fatalf("the engine it needs is missing: %v", err)
	}
	if !p.Status(ctx).Ready || p.engineReady(ctx, "v2.0.3").Ready {
		t.Fatal("the default engine is ready, the other one is not")
	}
	if err := p.InstallEngine(ctx, "v2.0.3", emit); err != nil {
		t.Fatal(err)
	}
	if !p.engineReady(ctx, "v2.0.3").Ready || p.EngineDir("v2.0.3") == p.RuntimeDir() {
		t.Fatal("installed in its own folder")
	}
	if _, err := os.Stat(filepath.Join(p.RuntimeDir(), "bin")); err != nil {
		t.Fatal("the default engine is untouched")
	}
	if _, err := p.Generate(ctx, Request{Package: "tts.v2", Text: "hi"}); err != nil {
		t.Fatalf("now it runs: %v", err)
	}
	if err := p.InstallEngine(ctx, "v9.9.9", emit); err == nil {
		t.Error("an engine that is not pinned")
	}
}

func TestHandlerInstallStreamsAndUninstall(t *testing.T) {
	d := newOnDemand(t)
	h := NewHandler(d.p, "tok", nil)
	spec := d.spec("vits-piper-en_US-amy-low.tar.bz2", d.piper)
	body, _ := json.Marshal(InstallRequest{Name: spec.Name, URL: spec.URL, SHA256: spec.SHA256, Size: spec.Size})

	if w := call(h, "POST", "/api/onnx/install", string(body), ""); w.Code != 403 {
		t.Fatalf("no token: %d", w.Code)
	}
	bad, _ := json.Marshal(InstallRequest{Name: spec.Name, URL: "https://example.com/x", SHA256: spec.SHA256})
	if w := call(h, "POST", "/api/onnx/install", string(bad), "tok"); w.Code != 400 {
		t.Fatalf("a URL from elsewhere: %d %s", w.Code, w.Body)
	}
	w := call(h, "POST", "/api/onnx/install", string(body), "tok")
	if w.Code != 200 || !strings.Contains(w.Header().Get("Content-Type"), "ndjson") {
		t.Fatalf("install: %d %s", w.Code, w.Body)
	}
	var last map[string]any
	lines := 0
	sc := bufio.NewScanner(w.Body)
	for sc.Scan() {
		lines++
		last = nil
		if err := json.Unmarshal(sc.Bytes(), &last); err != nil {
			t.Fatalf("each line is JSON: %q", sc.Text())
		}
	}
	if lines < 3 || last["done"] != true || last["ok"] != true || last["package"] != "onnx:vits-piper-en_US-amy-low" {
		t.Fatalf("progress lines then a final one: %d lines, last %v", lines, last)
	}
	if w := call(h, "GET", "/api/onnx/engines", "", "tok"); !strings.Contains(w.Body.String(), `"user":true`) || !strings.Contains(w.Body.String(), `"installed":true`) {
		t.Fatalf("engines: %s", w.Body)
	}
	if w := call(h, "POST", "/api/onnx/speech", `{"package":"onnx:vits-piper-en_US-amy-low","input":"hello","voice":5}`, "tok"); w.Code != 200 {
		t.Fatalf("speech with an unknown voice count accepts any voice: %d %s", w.Code, w.Body)
	}
	if w := call(h, "POST", "/api/onnx/uninstall", `{"package":"nope"}`, "tok"); w.Code != 404 {
		t.Fatalf("unknown: %d", w.Code)
	}
	if w := call(h, "POST", "/api/onnx/uninstall", `{"package":"onnx:vits-piper-en_US-amy-low"}`, "tok"); w.Code != 200 {
		t.Fatalf("uninstall: %d %s", w.Code, w.Body)
	}
	if len(d.p.UserModels()) != 0 {
		t.Error("removed")
	}
	if !d.p.Status(context.Background()).Ready {
		t.Error("the engine stays")
	}
}

// A pinned model's files can be removed alone (the runtime and the other engines stay), and installed
// again; an unknown package is a 404, and a model already on disk is not installed twice.
func TestHandlerRemovesAndReinstallsPinned(t *testing.T) {
	f, h := setup(t)
	if w := call(h, "POST", "/api/onnx/uninstall", `{"package":"tts.nope"}`, "tok"); w.Code != 404 {
		t.Fatalf("an unknown package: %d %s", w.Code, w.Body)
	}
	if w := call(h, "POST", "/api/onnx/install-pinned", `{"package":"tts.fake"}`, "tok"); w.Code != 409 {
		t.Fatalf("installing a pinned model that is on disk: %d %s", w.Code, w.Body)
	}
	if w := call(h, "POST", "/api/onnx/uninstall", `{"package":"tts.fake"}`, "tok"); w.Code != 200 {
		t.Fatalf("removing a pinned model: %d %s", w.Code, w.Body)
	}
	m, _ := f.p.model("tts.fake")
	if _, err := os.Stat(f.p.ModelDir(m)); err == nil {
		t.Fatal("the pinned model's folder is still there")
	}
	if !f.p.Status(context.Background()).Ready {
		t.Fatal("the runtime must stay")
	}
	if w := call(h, "POST", "/api/onnx/install-pinned", `{"package":"tts.fake"}`, "tok"); w.Code != 200 || !strings.Contains(w.Body.String(), `"ok":true`) {
		t.Fatalf("reinstalling the pinned model: %d %s", w.Code, w.Body)
	}
	if w := call(h, "POST", "/api/onnx/install-pinned", `{"package":"tts.nope"}`, "tok"); w.Code != 400 {
		t.Fatalf("an unknown package is not pinned: %d %s", w.Code, w.Body)
	}
}

// The catalog is mounted under the control API: behind the same token, with the
// prefix taken off, and the platform's own CatalogServer lists every source and
// annotates (no network: nothing is asked until a request comes).
func TestHandlerServesTheCatalog(t *testing.T) {
	d := newOnDemand(t)
	h := NewHandler(d.p, "tok", nil)
	h.Catalog = (&modelcatalog.Server{Providers: []modelcatalog.Provider{fakeProvider{}}, Annotate: Annotate}).Handler()

	if w := call(h, "GET", "/api/onnx/catalog/models", "", ""); w.Code != 403 {
		t.Fatalf("the catalog is behind the token too: %d", w.Code)
	}
	w := call(h, "GET", "/api/onnx/catalog/models?q=amy", "", "tok")
	if w.Code != 200 || !strings.Contains(w.Body.String(), "vits-piper-en_US-amy-low.tar.bz2") ||
		!strings.Contains(w.Body.String(), `"engine": "sherpa-onnx v1.13.8"`) || !strings.Contains(w.Body.String(), `"runnable": true`) {
		t.Fatalf("models: %d %s", w.Code, w.Body)
	}
	if w := call(h, "GET", "/api/onnx/catalog/facets", "", "tok"); w.Code != 200 || !strings.Contains(w.Body.String(), `"tts": 1`) {
		t.Fatalf("facets: %d %s", w.Code, w.Body)
	}
	if w := call(h, "GET", "/api/onnx/catalog/nope", "", "tok"); w.Code != 404 {
		t.Fatalf("unknown catalog route: %d", w.Code)
	}
}

type fakeProvider struct{}

func (fakeProvider) Name() string { return "fake" }
func (fakeProvider) Get(context.Context, bool) (modelcatalog.Snapshot, error) {
	e := modelcatalog.ParseName("vits-piper-en_US-amy-low.tar.bz2")
	e.Origin, e.Task = "sherpa-onnx", modelcatalog.TaskTTS
	return modelcatalog.Snapshot{Source: "fake", Entries: []modelcatalog.Entry{e}}, nil
}

func TestCatalogServerHasEverySource(t *testing.T) {
	d := newOnDemand(t)
	srv := d.p.CatalogServer()
	if want := len(modelcatalog.SherpaReleases) + 1; len(srv.Providers) != want || srv.HF == nil || srv.Annotate == nil {
		t.Fatalf("%d providers, want the %d sherpa-onnx releases and Hugging Face; hf=%v annotate=%v", len(srv.Providers), want-1, srv.HF != nil, srv.Annotate != nil)
	}
	d.p.models = []Model{{Package: "p", Archive: Archive{URL: "https://x/pinned.tar.bz2"}}}
	if !srv.PinnedURLs()["https://x/pinned.tar.bz2"] {
		t.Error("pinned models are marked in the catalog")
	}
}
