package extcatalog

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/torchrows"
)

const kyutaiPkg = "tts_webui_extension.kyutai_tts"

// Kyutai TTS needs moshi, which wants torch<2.10 while the torch rows are 2.11: the entry is an own-venv engine that asks for the
// capped row ("torch_cap"), and sets NO_TORCH_COMPILE (moshi compiles with inductor otherwise, which needs a C++ compiler).
func TestKyutaiEntryIsAnOwnVenvEngineOnTheCappedTorchRow(t *testing.T) {
	root, err := filepath.Abs("../../../../")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(root, "extensions.json")); err != nil {
		t.Skipf("no extensions.json at %s", root)
	}
	s := New(Options{Root: root, Token: "tok"})
	e, err := s.find(kyutaiPkg)
	if err != nil {
		t.Fatalf("the entry is not in the catalog: %v", err)
	}
	for k, want := range map[string]string{
		"proxy": "native", "openai_model": "kyutai-tts", "torch_cap": torchrows.Cap29, "extension_class": "text-to-speech",
		"requirements": "git+https://github.com/rsxdalv/tts_webui_extension.kyutai_tts@main",
	} {
		if got := e.Str(k); got != want {
			t.Errorf("%s = %q, want %q", k, got, want)
		}
	}
	if env, err := s.EngineEnv(kyutaiPkg); err != nil || strings.Join(env, ",") != "NO_TORCH_COMPILE=1" {
		t.Errorf("env = %v, %v", env, err)
	}
	// what the uv platform is handed: the cap, so no row's torch 2.11 is left for moshi's requirement to replace
	toks, _ := shellSplit(e.Str("requirements"))
	if pe := s.platformEntry(e, toks); !pe.Own || pe.TorchCap != "2.9" || pe.TorchRow != "" {
		t.Errorf("platform entry: %+v", pe)
	}
	// no row that has a capped sibling is left without one, and the entry's description does not promise cloning
	if d := strings.ToLower(e.Str("description")); !strings.Contains(d, "did not release cloning") {
		t.Errorf("description must say that cloning from your own audio is not offered: %q", d)
	}
	g, err := s.RequiresGraph(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if r := g.Entries[kyutaiPkg].Requires; len(r) != 1 || r[0] != "uv" {
		t.Errorf("requires %v", r)
	}
}

// The embedded copy of the catalog (what a fresh install has) and the app's list say the same about this entry.
func TestKyutaiEntryIsTheSameInTheAppsListAndTheEmbeddedCatalog(t *testing.T) {
	read := func(rel string) map[string]any {
		b, err := os.ReadFile(rel)
		if err != nil {
			t.Fatal(err)
		}
		var doc struct {
			Tabs map[string][]map[string]any `json:"tabsInGroups"`
		}
		if err := json.Unmarshal(b, &doc); err != nil {
			t.Fatal(err)
		}
		for _, l := range doc.Tabs {
			for _, e := range l {
				if e["package_name"] == kyutaiPkg {
					return e
				}
			}
		}
		t.Fatalf("%s has no %s", rel, kyutaiPkg)
		return nil
	}
	a, b := read("../../../../extensions.json"), read("catalogdata/extensions.json")
	ja, _ := json.Marshal(a)
	jb, _ := json.Marshal(b)
	if string(ja) != string(jb) {
		t.Errorf("the two entries differ:\n%s\n%s", ja, jb)
	}
}

// A catalog layer that does not know "torch_cap" (a fetched or old copy) must not turn the engine into one on the newest torch.
func TestTorchCapComesFromTheAppsListWhateverTheCatalogLayerSays(t *testing.T) {
	s, root := newStore(t)
	writeFile(t, root, "extensions.json", `{"tabs":[`+entry("eng.moshi", "Moshi", `"proxy":"native"`, `"torch_cap":"2.9"`)+`]}`)
	writeFile(t, root, "data/extensions-catalog/lib/extensions.json", `{"tabsInGroups":{"text-to-speech":[`+
		entry("eng.moshi", "Moshi", `"proxy":"native"`)+`]}}`)
	e, err := s.find("eng.moshi")
	if err != nil {
		t.Fatal(err)
	}
	if e.Str("torch_cap") != "2.9" {
		t.Errorf("torch_cap = %q", e.Str("torch_cap"))
	}
}
