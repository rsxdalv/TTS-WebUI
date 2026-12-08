package audiocpp

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/espeak"
)

// espeakFixture is an installed platform with two models that need eSpeak and one that does
// not, and a server that has their files and a small eSpeak wheel. The second return counts
// the wheel's downloads.
func espeakFixture(t *testing.T) (*Platform, []Model, *atomic.Int32) {
	t.Helper()
	gguf := []byte(strings.Repeat("g", 3000))
	wheel, wheelSum := zipOf(t, map[string]string{
		"espeakng_loader/espeak-ng.dll":          "dll",
		"espeakng_loader/espeak-ng-data/en_dict": "dict",
	})
	var wheels atomic.Int32
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, ".whl") {
			wheels.Add(1)
			w.Write(wheel)
			return
		}
		w.Write(gguf)
	}))
	t.Cleanup(srv.Close)
	model := func(id string, needs bool) Model {
		return Model{Package: "audiocpp_" + id, ID: id, Dir: id, GGUF: "m.gguf", Espeak: needs,
			Files: []File{{"m.gguf", srv.URL + "/m.gguf", sum(gguf), int64(len(gguf))}}}
	}
	models := []Model{model("one", true), model("two", true), model("plain", false)}
	f := newFixture(t, map[string]string{serverName(): "x"}, nil)
	p := New(Options{Root: f.p.root, Archive: f.p.archive, Client: srv.Client(), Models: models,
		EspeakArchive: &espeak.Archive{URL: srv.URL + "/e.whl", SHA256: wheelSum, Size: int64(len(wheel))}})
	if err := p.Install(context.Background(), func(string) {}); err != nil {
		t.Fatal(err)
	}
	return p, models, &wheels
}

func install(t *testing.T, p *Platform, m Model) {
	t.Helper()
	var lines []string
	if !p.Create(context.Background(), platform.Entry{Package: m.Package}, func(l string) { lines = append(lines, l) }) {
		t.Fatalf("install %s: %v", m.ID, lines)
	}
}

func TestModelsThatNeedEspeakShareOneCopy(t *testing.T) {
	p, models, wheels := espeakFixture(t)
	one, two, plain := models[0], models[1], models[2]
	install(t, p, plain)
	if wheels.Load() != 0 || p.espeak().Installed() || espeakEnv(p, []Model{plain}) != nil {
		t.Fatalf("a model with no use for eSpeak brought it: %d downloads", wheels.Load())
	}
	install(t, p, one)
	install(t, p, two)
	if wheels.Load() != 1 {
		t.Errorf("eSpeak was downloaded %d times", wheels.Load())
	}
	dir := filepath.Join(p.root.Dir(), "platforms", "espeak")
	if env := espeakEnv(p, models); len(env) != 2 || env[0] != "ESPEAK_DATA_PATH="+dir {
		t.Errorf("env = %v", env)
	}
	// Removing a model leaves the shared copy for the others.
	if !p.Remove(context.Background(), platform.Entry{Package: one.Package}, func(string) {}) || !p.espeak().Installed() {
		t.Error("removing a model took eSpeak with it")
	}
}

// An install made before the shared copy has eSpeak in a model's own folder (Kokoro): it
// keeps working without a download.
func TestEspeakInAModelsOwnFolderIsStillUsed(t *testing.T) {
	p, models, wheels := espeakFixture(t)
	old := filepath.Join(p.ModelDir(models[1]), "espeak")
	if err := os.MkdirAll(old, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(old, "espeak-ng.dll"), []byte("dll"), 0o644); err != nil {
		t.Fatal(err)
	}
	if env := espeakEnv(p, models); len(env) != 2 || env[0] != "ESPEAK_DATA_PATH="+old {
		t.Errorf("env = %v", env)
	}
	if wheels.Load() != 0 {
		t.Errorf("%d downloads", wheels.Load())
	}
}

func TestTheFamiliesThatNeedEspeakAreMarked(t *testing.T) {
	seen := map[string]bool{}
	for _, m := range Models {
		want := espeakFamilies[m.Family] || m.Family == "kokoro_tts"
		if m.Espeak != want {
			t.Errorf("%s (%s): Espeak = %v", m.Package, m.Family, m.Espeak)
		}
		if m.Espeak && !strings.Contains(m.License, "GPL") {
			t.Errorf("%s: license %q does not name eSpeak's", m.Package, m.License)
		}
		seen[m.Family] = true
	}
	// A rename in the generated list shows up here.
	for family := range espeakFamilies {
		if !seen[family] {
			t.Errorf("%s is not an offered family", family)
		}
	}
	k, ok := ModelFor("audiocpp_kokoro_82m")
	if !ok || len(k.Voices) != 49 || !k.HasVoice("af_heart") || !k.HasVoice("zf_xiaobei") || k.HasVoice("jf_alpha") {
		t.Errorf("kokoro = %+v %v", k.Voices, ok)
	}
}
