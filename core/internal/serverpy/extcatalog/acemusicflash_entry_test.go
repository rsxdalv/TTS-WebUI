package extcatalog

import (
	"os"
	"path/filepath"
	"testing"
)

const aceMusicFlashPkg = "tts_webui_extension.ace_music_flash"

// ACE Music Flash runs in its own venv on Python 3.13, and on the cu130 row (torch 2.14.0) where the GPU choice is a modern
// NVIDIA card; a Mac, an AMD card or a card older than Turing keeps its own row (the extension's own fallback runs the
// upstream `acemusic setup` for those).
func TestAceMusicFlashEntryAsksForPython313AndCU130OnlyForNVIDIA(t *testing.T) {
	root, err := filepath.Abs("../../../../")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(root, "extensions.json")); err != nil {
		t.Skipf("no extensions.json at %s", root)
	}
	s := New(Options{Root: root, Token: "tok"})
	e, err := s.find(aceMusicFlashPkg)
	if err != nil {
		t.Fatalf("the entry is not in the catalog: %v", err)
	}
	if e.Str("proxy") != "native" || e.Str("python") != "3.13" || e.Str("torch") != "" {
		t.Errorf("proxy %q, python %q, torch %q", e.Str("proxy"), e.Str("python"), e.Str("torch"))
	}
	pe := s.platformEntry(e, []string{"x"})
	if !pe.Own || pe.Python != "3.13" || len(pe.TorchByGPU) != 1 || pe.TorchByGPU["NVIDIA GPU"] != "cu130" {
		t.Errorf("platform entry: %+v", pe)
	}
}

// The catalog layers do not know "python" or "torch_by_gpu": the app's list decides, like torch_cap.
func TestPythonAndTorchRowComeFromTheAppsListWhateverTheCatalogLayerSays(t *testing.T) {
	s, root := newStore(t)
	writeFile(t, root, "extensions.json", `{"tabs":[`+entry("eng.ace", "Ace", `"proxy":"native"`, `"python":"3.13"`,
		`"torch_by_gpu":{"NVIDIA GPU":"cu130"}`)+`]}`)
	writeFile(t, root, "data/extensions-catalog/lib/extensions.json", `{"tabsInGroups":{"audio-music-generation":[`+
		entry("eng.ace", "Ace", `"proxy":"native"`)+`]}}`)
	e, err := s.find("eng.ace")
	if err != nil {
		t.Fatal(err)
	}
	if e.Str("python") != "3.13" {
		t.Errorf("python = %q", e.Str("python"))
	}
	if m := entryTorchByGPU(e); len(m) != 1 || m["NVIDIA GPU"] != "cu130" {
		t.Errorf("torch_by_gpu = %v", m)
	}
}

func TestEntryTorchByGPUReadsOnlyAnObjectOfRowNames(t *testing.T) {
	for js, want := range map[string]int{
		`{"torch_by_gpu":{"NVIDIA GPU":"cu130"}}`:               1,
		`{"torch_by_gpu":{"NVIDIA GPU":" cu130 ","CPU":"cpu"}}`: 2,
		`{}`:                                 0,
		`{"torch_by_gpu":{}}`:                0,
		`{"torch_by_gpu":"cu130"}`:           0,
		`{"torch_by_gpu":["cu130"]}`:         0,
		`{"torch_by_gpu":{"NVIDIA GPU":1}}`:  0,
		`{"torch_by_gpu":{"NVIDIA GPU":""}}`: 0,
		`{"torch_by_gpu":{"NVIDIA GPU":"cu130","AMD GPU (ROCM)":null}}`: 0,
	} {
		if got := entryTorchByGPU(entryOf(t, js)); len(got) != want {
			t.Errorf("%s: %v", js, got)
		}
	}
	if got := entryTorchByGPU(entryOf(t, `{"torch_by_gpu":{"NVIDIA GPU":" cu130 "}}`)); got["NVIDIA GPU"] != "cu130" {
		t.Errorf("not trimmed: %v", got)
	}
}
