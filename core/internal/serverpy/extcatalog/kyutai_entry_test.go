package extcatalog

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const kyutaiPkg = "tts_webui_extension.kyutai_tts"

// Kyutai TTS needs moshi, which declares torch<2.10 while the torch rows are 2.11 (moshi ran on 2.11 on the CPU): the entry is an
// own-venv engine on the normal torch row that tells uv to override moshi's pin ("overrides"), not one on a capped row, and it
// sets NO_TORCH_COMPILE (moshi compiles with inductor otherwise, which needs a C++ compiler).
func TestKyutaiEntryIsAnOwnVenvEngineOnTheNormalTorchRowWithMoshisPinOverridden(t *testing.T) {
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
		"proxy": "native", "openai_model": "kyutai-tts", "torch_cap": "", "extension_class": "text-to-speech",
		"requirements": "git+https://github.com/rsxdalv/tts_webui_extension.kyutai_tts@main",
	} {
		if got := e.Str(k); got != want {
			t.Errorf("%s = %q, want %q", k, got, want)
		}
	}
	if env, err := s.EngineEnv(kyutaiPkg); err != nil || strings.Join(env, ",") != "NO_TORCH_COMPILE=1" {
		t.Errorf("env = %v, %v", env, err)
	}
	// what the uv platform is handed: the row's torch stays (no cap) and uv is told to ignore moshi's torch<2.10
	toks, _ := shellSplit(e.Str("requirements"))
	if pe := s.platformEntry(e, toks); !pe.Own || pe.TorchCap != "" || pe.TorchRow != "" || len(pe.Overrides) != 1 || pe.Overrides[0] != "torch>=2.2" {
		t.Errorf("platform entry: %+v", pe)
	}
	// the entry's description does not promise cloning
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
	for _, k := range appListOnly {
		delete(a, k)
	}
	ja, _ := json.Marshal(a)
	jb, _ := json.Marshal(b)
	if string(ja) != string(jb) {
		t.Errorf("the two entries differ:\n%s\n%s", ja, jb)
	}
}

// A catalog layer that does not know "torch_cap" or "overrides" (a fetched or old copy) must not turn the engine into one that the
// newest torch or a package's own pin breaks.
func TestTorchCapAndOverridesComeFromTheAppsListWhateverTheCatalogLayerSays(t *testing.T) {
	s, root := newStore(t)
	writeFile(t, root, "extensions.json", `{"tabs":[`+entry("eng.moshi", "Moshi", `"proxy":"native"`, `"torch_cap":"2.9"`, `"overrides":["torch>=2.2"]`)+`]}`)
	writeFile(t, root, "data/extensions-catalog/lib/extensions.json", `{"tabsInGroups":{"text-to-speech":[`+
		entry("eng.moshi", "Moshi", `"proxy":"native"`)+`]}}`)
	e, err := s.find("eng.moshi")
	if err != nil {
		t.Fatal(err)
	}
	if e.Str("torch_cap") != "2.9" {
		t.Errorf("torch_cap = %q", e.Str("torch_cap"))
	}
	if o := entryOverrides(e); len(o) != 1 || o[0] != "torch>=2.2" {
		t.Errorf("overrides = %v", o)
	}
}

func TestEntryOverridesReadsOnlyAListOfSingleLineStrings(t *testing.T) {
	for js, want := range map[string]int{
		`{"overrides":["torch>=2.2"," numpy<2.3 "]}`: 2,
		`{}`:                         0,
		`{"overrides":"torch>=2.2"}`: 0,
		`{"overrides":[1]}`:          0,
		`{"overrides":["a\nb"]}`:     0,
		`{"overrides":[""]}`:         0,
	} {
		if got := entryOverrides(entryOf(t, js)); len(got) != want {
			t.Errorf("%s: %v", js, got)
		}
	}
}
