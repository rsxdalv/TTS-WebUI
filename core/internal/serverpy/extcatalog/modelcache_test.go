package extcatalog

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/appenv"
)

func obj(kv ...string) *Obj {
	o := &Obj{Vals: map[string]any{}}
	for i := 0; i < len(kv); i += 2 {
		o.Set(kv[i], kv[i+1])
	}
	return o
}

func TestChooseModelCache(t *testing.T) {
	root := t.TempDir()
	s := &Store{opts: Options{Root: root}}
	withUV := plan{Platforms: []string{"uv"}}
	abs := filepath.Join(t.TempDir(), "models")

	for _, c := range []struct {
		name string
		pl   plan
		o    *Obj
		want string // error text, "" for none
		kind string
	}{
		{"nothing asked", withUV, obj(), "", ""},
		{"default", withUV, obj("model_cache", "default"), "", "default"},
		{"self-contained", withUV, obj("model_cache", "self-contained"), "", "self-contained"},
		{"custom", withUV, obj("model_cache", "custom", "model_cache_path", abs), "", "custom"},
		{"custom needs a path", withUV, obj("model_cache", "custom"), "absolute", ""},
		{"relative path refused", withUV, obj("model_cache", "custom", "model_cache_path", "models"), "absolute", ""},
		{"path without custom", withUV, obj("model_cache_path", abs), "needs model_cache", ""},
		{"path with self-contained", withUV, obj("model_cache", "self-contained", "model_cache_path", abs), "only for", ""},
		{"unknown kind", withUV, obj("model_cache", "elsewhere"), "must be one of", ""},
		{"no uv in the plan", plan{Platforms: []string{"onnx"}}, obj("model_cache", "default"), "uv platform", ""},
	} {
		pl := c.pl
		err := s.chooseModelCache(&pl, c.o)
		if c.want == "" && err != nil || c.want != "" && (err == nil || !strings.Contains(err.Error(), c.want)) {
			t.Errorf("%s: err = %v, want %q", c.name, err, c.want)
		}
		if err == nil && pl.Cache.Kind != c.kind {
			t.Errorf("%s: kind = %q, want %q", c.name, pl.Cache.Kind, c.kind)
		}
	}
}

func TestApplyModelCacheWritesEnvAndKeepsTheRest(t *testing.T) {
	root := t.TempDir()
	s := &Store{opts: Options{Root: root}}
	// An existing .env: an XDG value that stays and a hub cache that would beat HF_HOME.
	if err := appenv.SaveModelLocations(root, appenv.ModelLocations{HuggingFaceHubCache: "D:/old", XDGCacheHome: "D:/xdg"}); err != nil {
		t.Fatal(err)
	}
	var lines []string
	emit := func(l string) { lines = append(lines, l) }

	// default leaves .env alone.
	if err := s.applyModelCache(cacheChoice{Kind: cacheDefault}, emit); err != nil {
		t.Fatal(err)
	}
	if got, _ := appenv.LoadModelLocations(root); got.HuggingFaceHubCache != "D:/old" || got.HFHome != "" {
		t.Fatalf("default changed .env: %+v", got)
	}

	base := filepath.Join(root, "data", "model-cache")
	if err := s.applyModelCache(cacheChoice{Kind: cacheSelfContained, Base: base}, emit); err != nil {
		t.Fatal(err)
	}
	got, err := appenv.LoadModelLocations(root)
	if err != nil {
		t.Fatal(err)
	}
	if got.HFHome != filepath.Join(base, "huggingface") || got.TorchHome != filepath.Join(base, "torch") {
		t.Fatalf("locations: %+v", got)
	}
	if got.HuggingFaceHubCache != "" || got.XDGCacheHome != "D:/xdg" {
		t.Fatalf("the hub cache must be cleared and XDG kept: %+v", got)
	}
	for _, d := range []string{got.HFHome, got.TorchHome} {
		if fi, err := os.Stat(d); err != nil || !fi.IsDir() {
			t.Errorf("%s was not made: %v", d, err)
		}
	}
	if !strings.Contains(strings.Join(lines, "\n"), "HUGGINGFACE_HUB_CACHE was D:/old") {
		t.Errorf("dropping the hub cache was not said: %v", lines)
	}
}
