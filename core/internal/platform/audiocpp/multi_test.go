package audiocpp

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform"
)

const twoRepos = `{
 "hf_repo": "audio-cpp/audio.cpp-gguf", "hf_revision": "aaaa",
 "families": [
  {"family": "kokoro_tts", "name": "Kokoro", "status": "supported", "modes": ["streaming"], "voices": ["af_heart"],
   "packages": [{"id": "own_pkg", "name": "Own", "gguf": "m.gguf", "offer": true,
     "files": [{"rel": "m.gguf", "path": "Own/m.gguf", "sha256": "x", "size": 10}]}]},
  {"family": "zonos3", "name": "Zonos", "status": "community", "modes": ["streaming"],
   "packages": [{"id": "zonos_pkg", "name": "Zonos Mini", "gguf": "backbone.gguf", "ggufs": ["backbone.gguf", "zac.gguf", "spk.gguf"],
     "repo": "Zyphra/ZONOS3-Mini", "revision": "bbbb", "offer": true,
     "files": [
      {"rel": "backbone.gguf", "path": "gguf/backbone.gguf", "sha256": "x", "size": 10},
      {"rel": "zac.gguf", "path": "gguf/zac.gguf", "sha256": "x", "size": 10},
      {"rel": "spk.gguf", "path": "gguf/spk.gguf", "sha256": "x", "size": 10}]}]},
  {"family": "skipped", "name": "Not offered", "status": "community",
   "packages": [{"id": "no", "name": "No", "gguf": "n.gguf", "offer": false, "files": []}]}
 ]}`

// A package outside the file's own repository is read from its own repository at its
// own commit, and a model with several GGUF files keeps all of them, the main one first.
func TestPackagesOfOtherReposAndSeveralGGUFs(t *testing.T) {
	ms, err := modelsFromJSON([]byte(twoRepos), nil)
	if err != nil {
		t.Fatal(err)
	}
	if len(ms) != 2 {
		t.Fatalf("%d models, want the 2 offered ones", len(ms))
	}
	own, z := ms[0], ms[1]
	if own.Repo != "" || own.Files[0].URL != "https://huggingface.co/audio-cpp/audio.cpp-gguf/resolve/aaaa/Own/m.gguf" || len(own.GGUFs) != 0 {
		t.Errorf("a package of the main repository: %+v", own)
	}
	if z.Repo != "Zyphra/ZONOS3-Mini" || z.Files[1].URL != "https://huggingface.co/Zyphra/ZONOS3-Mini/resolve/bbbb/gguf/zac.gguf" {
		t.Errorf("a package of another repository: repo %q, url %q", z.Repo, z.Files[1].URL)
	}
	if z.GGUF != "backbone.gguf" || strings.Join(z.ModelFiles(), ",") != "backbone.gguf,zac.gguf,spk.gguf" {
		t.Errorf("model files: main %q, all %v", z.GGUF, z.ModelFiles())
	}
	if own.ModelFiles()[0] != "m.gguf" || len(own.ModelFiles()) != 1 {
		t.Errorf("a one-file model: %v", own.ModelFiles())
	}
}

// A model with several GGUF files is installed only when every one is there, and the
// server is given the main one.
func TestSeveralGGUFsMustAllBeThere(t *testing.T) {
	a, b := []byte(strings.Repeat("a", 3000)), []byte(strings.Repeat("b", 2000))
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, "main.gguf") {
			w.Write(a)
			return
		}
		w.Write(b)
	}))
	t.Cleanup(srv.Close)
	m := Model{Package: "audiocpp_multi", ID: "multi", Dir: "multi", GGUF: "main.gguf", GGUFs: []string{"main.gguf", "codec.gguf"},
		Files: []File{{"main.gguf", srv.URL + "/main.gguf", sum(a), int64(len(a))}, {"codec.gguf", srv.URL + "/codec.gguf", sum(b), int64(len(b))}}}
	f := newFixture(t, map[string]string{serverName(): "x"}, nil)
	p := New(Options{Root: f.p.root, Archive: f.p.archive, Client: srv.Client(), Models: []Model{m}})
	if err := p.Install(context.Background(), func(string) {}); err != nil {
		t.Fatal(err)
	}
	e, ctx := platform.Entry{Package: "audiocpp_multi"}, context.Background()
	if !p.Create(ctx, e, func(string) {}) || !p.EntryStatus(ctx, e).Installed {
		t.Fatal("not installed after Create")
	}
	if err := os.Remove(filepath.Join(p.ModelDir(m), "codec.gguf")); err != nil {
		t.Fatal(err)
	}
	if st := p.EntryStatus(ctx, e); st.Installed || !st.Partial {
		t.Errorf("one of two GGUF files is gone: %+v", st)
	}
	raw, err := p.config([]Model{m}, 1234)
	if err != nil {
		t.Fatal(err)
	}
	var conf struct {
		Models []struct{ Path string }
	}
	if err := json.Unmarshal(raw, &conf); err != nil || len(conf.Models) != 1 || !strings.HasSuffix(conf.Models[0].Path, "multi/main.gguf") {
		t.Errorf("the server is given %+v (%v): want the main GGUF", conf.Models, err)
	}
}
