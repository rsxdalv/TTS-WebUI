package extcatalog

import (
	"context"
	"os"
	"path/filepath"
	"strings"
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
	if !pe.Own || pe.Python != "3.13" || len(pe.TorchByGPU) != 2 || pe.TorchByGPU["NVIDIA GPU"] != "cu130" || pe.TorchByGPU["CPU"] != "cpu214" {
		t.Errorf("platform entry: %+v", pe)
	}
	// Only an NVIDIA card (per OS), an Apple chip and a machine with no GPU (CPU: acemusic[pytorch] on the cpu214 row, no
	// vLLM) get packages; the listing is exactly these keys, so an AMD, Intel, legacy NVIDIA or Moore Threads machine gets none.
	rg := pe.RequirementsByGPU
	if len(rg) != 4 || len(rg["NVIDIA GPU|linux"]) != 2 || len(rg["NVIDIA GPU|windows"]) != 3 || len(rg["Apple M Series Chip"]) != 1 || len(rg["CPU"]) != 1 {
		t.Fatalf("requirements_by_gpu: %v", rg)
	}
	for key, toks := range rg {
		for _, tok := range toks {
			if err := checkRequirement(tok); err != nil {
				t.Errorf("%s: %v", key, err)
			}
		}
	}
	if !strings.Contains(rg["NVIDIA GPU|linux"][0], "#egg=acemusic[pytorch,vllm]") || !strings.Contains(rg["Apple M Series Chip"][0], "#egg=acemusic[mlx]") ||
		!strings.HasSuffix(rg["CPU"][0], "#egg=acemusic[pytorch]") {
		t.Errorf("extras: %v", rg)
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

func TestEntryRequirementsByGPUReadsListsOfAcceptedRequirements(t *testing.T) {
	const git = "git+https://github.com/ACE-Music/ACE-Music-V1-Flash@54cc0996633b726a1d01c7cec9e05816ef9b758e#egg=acemusic[pytorch,vllm]"
	got, err := entryRequirementsByGPU(entryOf(t, `{"requirements_by_gpu":{"NVIDIA GPU|linux":["`+git+`"," vllm==0.34.0 "],"Apple M Series Chip":["`+git+`"]}}`))
	if err != nil || len(got) != 2 || len(got["NVIDIA GPU|linux"]) != 2 || got["NVIDIA GPU|linux"][1] != "vllm==0.34.0" {
		t.Fatalf("%v %v", got, err)
	}
	// no key, or an empty one: none, and no error
	for _, js := range []string{`{}`, `{"requirements_by_gpu":{}}`} {
		if got, err := entryRequirementsByGPU(entryOf(t, js)); got != nil || err != nil {
			t.Errorf("%s: %v %v", js, got, err)
		}
	}
	// everything the entry's own requirements refuse is refused here too; a wrong shape is an error, not "none"
	for _, js := range []string{
		`{"requirements_by_gpu":"vllm"}`,
		`{"requirements_by_gpu":["vllm"]}`,
		`{"requirements_by_gpu":{"NVIDIA GPU":"vllm"}}`,
		`{"requirements_by_gpu":{"NVIDIA GPU":[1]}}`,
		`{"requirements_by_gpu":{"NVIDIA GPU":["vllm ; sys_platform == 'linux'"]}}`,
		`{"requirements_by_gpu":{"NVIDIA GPU":["acemusic @ https://example.com/a.whl"]}}`,
		`{"requirements_by_gpu":{"NVIDIA GPU":["--index-url=https://example.com"]}}`,
		`{"requirements_by_gpu":{"NVIDIA GPU":["git+ssh://github.com/a/b"]}}`,
		`{"requirements_by_gpu":{"NVIDIA GPU":["./local"]}}`,
		`{"requirements_by_gpu":{"NVIDIA GPU":["pkg;rm -rf"]}}`,
		`{"requirements_by_gpu":{"NVIDIA GPU":[""]}}`,
	} {
		if got, err := entryRequirementsByGPU(entryOf(t, js)); err == nil || got != nil {
			t.Errorf("%s: accepted %v", js, got)
		}
		if got := lenientRequirementsByGPU(entryOf(t, js)); got != nil {
			t.Errorf("%s: the lenient reader kept %v", js, got)
		}
	}
}

// A bad list refuses the install: the venv is not built without the packages the entry meant to add.
func TestAnInstallWithABadRequirementsByGPURunsNothing(t *testing.T) {
	s, root := newStore(t)
	writeFile(t, root, "extensions.json", `{"tabs":[`+entry("eng.ace", "Ace", `"proxy":"native"`,
		`"requirements_by_gpu":{"NVIDIA GPU":["vllm ; sys_platform == 'linux'"]}`)+`]}`)
	e, err := s.find("eng.ace")
	if err != nil {
		t.Fatal(err)
	}
	var lines []string
	if s.venvSetupTokens(context.Background(), e, []string{"x"}, func(l string) { lines = append(lines, l) }) {
		t.Fatal("the install went ahead")
	}
	if len(lines) != 1 || !strings.Contains(lines[0], "requirements_by_gpu") {
		t.Fatalf("lines: %v", lines)
	}
}

// The catalog layers do not know the field either: the app's list decides.
func TestRequirementsByGPUComesFromTheAppsListWhateverTheCatalogLayerSays(t *testing.T) {
	s, root := newStore(t)
	writeFile(t, root, "extensions.json", `{"tabs":[`+entry("eng.ace", "Ace", `"proxy":"native"`,
		`"requirements_by_gpu":{"NVIDIA GPU|linux":["vllm==0.34.0"]}`)+`]}`)
	writeFile(t, root, "data/extensions-catalog/lib/extensions.json", `{"tabsInGroups":{"audio-music-generation":[`+
		entry("eng.ace", "Ace", `"proxy":"native"`)+`]}}`)
	e, err := s.find("eng.ace")
	if err != nil {
		t.Fatal(err)
	}
	if m := s.platformEntry(e, []string{"x"}).RequirementsByGPU; len(m["NVIDIA GPU|linux"]) != 1 {
		t.Errorf("requirements_by_gpu = %v", m)
	}
}
