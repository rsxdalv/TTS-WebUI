package modelsearch

import (
	"encoding/json"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/audiocpp"
)

const sample = `{
 "audiocpp_tag": "v0", "hf_repo": "audio-cpp/audio.cpp-gguf", "hf_revision": "abcdef0123456789",
 "skipped_why": {"empty": "the spec lists no packages"},
 "families": [
  {"family": "piper", "name": "Piper", "status": "supported", "tasks": ["tts"], "modes": ["offline"], "languages": ["en-US", "de-DE"],
   "tags": ["supported", "multi-gguf"],
   "packages": [
    {"id": "piper_q8", "name": "Piper q8", "format": "gguf", "default": true, "size_mb": 59, "offer": true, "files": [{"rel": "a.gguf", "path": "Piper/a b.gguf", "sha256": "x", "size": 1}]},
    {"id": "piper_two", "name": "Piper two", "format": "gguf", "size_mb": 200, "tags": ["multi-gguf"], "ggufs": ["a.gguf", "b.gguf"], "files": []}]},
  {"family": "odd", "name": "Odd ASR", "status": "community", "tasks": ["asr"], "modes": [], "tags": ["community", "third-party", "broken"],
   "packages": [
    {"id": "odd_bad", "name": "Odd", "format": "safetensors", "repo": "someone/odd", "revision": "r1", "size_mb": 5000, "tags": ["third-party", "broken", "not-gguf"], "files": []}]},
  {"family": "empty", "name": "Empty", "status": "experimental", "tasks": ["tts"], "tags": ["experimental", "no-package"], "packages": []}
 ]}`

func names(items []Family) []string {
	var out []string
	for _, f := range items {
		out = append(out, f.Family)
	}
	return out
}

func TestSearch(t *testing.T) {
	c, err := Load([]byte(sample))
	if err != nil {
		t.Fatal(err)
	}
	cases := []struct {
		name string
		q    Query
		want []string
		pkgs int
	}{
		{"everything, none hidden", Query{Limit: 10}, []string{"empty", "odd", "piper"}, 3},
		{"text", Query{Q: "piper", Limit: 10}, []string{"piper"}, 2},
		{"task", Query{Task: "asr", Limit: 10}, []string{"odd"}, 1},
		{"language prefix", Query{Lang: "de", Limit: 10}, []string{"piper"}, 2},
		{"package tag hides the package only", Query{NoTags: []string{"multi-gguf"}, Limit: 10}, []string{"empty", "odd", "piper"}, 2},
		{"tag filters packages", Query{Tags: []string{"multi-gguf"}, Limit: 10}, []string{"piper"}, 1},
		{"hide third-party and broken", Query{NoTags: []string{"third-party", "broken"}, Limit: 10}, []string{"empty", "piper"}, 2},
		{"family-level tag", Query{Tags: []string{"experimental"}, Limit: 10}, []string{"empty"}, 0},
		{"family-level tag hides a family", Query{NoTags: []string{"no-package"}, Limit: 10}, []string{"odd", "piper"}, 3},
		{"max size", Query{MaxMB: 100, Limit: 10}, []string{"piper"}, 1},
		{"offered", Query{Offered: true, Limit: 10}, []string{"piper"}, 1},
		{"format", Query{Format: "safetensors", Limit: 10}, []string{"odd"}, 1},
		{"sort largest first", Query{Sort: "-size", Limit: 1}, []string{"odd"}, 1},
	}
	for _, tc := range cases {
		total, items := c.Search(tc.q)
		got, pk := names(items), 0
		for _, f := range items {
			pk += len(f.Packages)
		}
		if tc.q.Sort == "" && total != len(tc.want) || len(got) != len(tc.want) || pk != tc.pkgs {
			t.Errorf("%s: got %v (%d packages, total %d), want %v (%d packages)", tc.name, got, pk, total, tc.want, tc.pkgs)
			continue
		}
		for i := range got {
			if got[i] != tc.want[i] {
				t.Errorf("%s: got %v, want %v", tc.name, got, tc.want)
			}
		}
	}
}

func TestDerivedFields(t *testing.T) {
	c, _ := Load([]byte(sample))
	_, items := c.Search(Query{Family: "piper", Limit: 1})
	p := items[0].Packages[0]
	if p.Repo != "audio-cpp/audio.cpp-gguf" || p.Files[0].URL != "https://huggingface.co/audio-cpp/audio.cpp-gguf/resolve/abcdef0123456789/Piper/a%20b.gguf" {
		t.Errorf("urls: %q %q", p.Repo, p.Files[0].URL)
	}
	_, items = c.Search(Query{Family: "odd", Limit: 1})
	if items[0].Packages[0].RepoURL != "https://huggingface.co/someone/odd/tree/r1" {
		t.Errorf("repo url: %q", items[0].Packages[0].RepoURL)
	}
	_, items = c.Search(Query{Family: "empty", Limit: 1})
	if items[0].NoPackage == "" {
		t.Error("a family without a package says why")
	}
}

func TestHTTP(t *testing.T) {
	c, _ := Load([]byte(sample))
	h := c.Handler(true)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest("GET", "/models?no_tag=broken,third-party&max_mb=100", nil))
	var body struct {
		Total int      `json:"total"`
		Items []Family `json:"items"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil || body.Total != 1 || rec.Header().Get("Access-Control-Allow-Origin") != "*" {
		t.Errorf("models: %v total %d cors %q: %s", err, body.Total, rec.Header().Get("Access-Control-Allow-Origin"), rec.Body.String())
	}
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest("GET", "/models/nope", nil))
	if rec.Code != 404 {
		t.Errorf("unknown family: %d", rec.Code)
	}
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest("GET", "/facets", nil))
	var fc Facets
	if err := json.Unmarshal(rec.Body.Bytes(), &fc); err != nil || fc.Families != 3 || fc.Packages != 3 || fc.Tags["broken"] != 1 || fc.Tasks["tts"] != 2 {
		t.Errorf("facets: %v %+v", err, fc)
	}
}

// The catalog that is compiled in loads, and has what the page and the platform rely on.
func TestEmbeddedCatalog(t *testing.T) {
	c, err := Embedded()
	if err != nil {
		t.Fatal(err)
	}
	if len(c.Families) < 100 || c.Packages() < 400 {
		t.Fatalf("%d families, %d packages: is catalog.json the full list?", len(c.Families), c.Packages())
	}
	_, items := c.Search(Query{Family: "zonos3", Limit: 1})
	if len(items) != 1 || len(items[0].Packages) == 0 || len(items[0].Packages[0].GGUFs) < 2 || items[0].Packages[0].Files[0].URL == "" {
		t.Errorf("zonos3: %+v", items)
	}
	if w := httptest.NewRecorder(); true {
		c.Handler(false).ServeHTTP(w, httptest.NewRequest("GET", "/facets", nil))
		if w.Header().Get("Access-Control-Allow-Origin") != "" {
			t.Error("the merged handler is same-origin: no CORS header")
		}
	}
}

// "installable" means the app installs it: not AuK or VibeASR, which do not run, and the
// extra packages the app does offer.
func TestEmbeddedOffersWhatTheAppInstalls(t *testing.T) {
	c, err := Embedded()
	if err != nil {
		t.Fatal(err)
	}
	_, items := c.Search(Query{Offered: true, Limit: 500})
	got := map[string]bool{}
	for _, f := range items {
		if f.Family == "auk" || f.Family == "vibeasr" {
			t.Errorf("%s is offered", f.Family)
		}
		for _, p := range f.Packages {
			got[p.ID] = true
		}
	}
	if len(got) != len(audiocpp.Models) {
		t.Errorf("%d packages offered, the app has %d models", len(got), len(audiocpp.Models))
	}
}

// Magenta RealTime 3 is written into catalog.json by hand (no release has it, the generator reads a tag), and
// the app's own model (audiocpp.Models) by hand too: they must agree on every file, or the search page would
// offer a package the install refuses.
func TestMagentaCatalogEntryAgreesWithTheAppsModel(t *testing.T) {
	c, err := Embedded()
	if err != nil {
		t.Fatal(err)
	}
	_, items := c.Search(Query{Family: "magenta_realtime_3", Limit: 5})
	if len(items) != 1 {
		t.Fatalf("%d families", len(items))
	}
	f := items[0]
	m, ok := audiocpp.ModelFor("audiocpp_magenta_realtime_3_base_q8_0")
	if !ok {
		t.Fatal("the app has no model for it")
	}
	var offered, other int
	for _, p := range f.Packages {
		if p.Offer {
			offered++
		}
		if p.ID == "magenta_realtime_3_base_q8_0" {
			other++
			if !p.Offer || len(p.Files) != 1 || p.Files[0].SHA256 != m.Files[0].SHA256 || p.Files[0].Size != m.Files[0].Size || p.Repo != m.Repo || !strings.Contains(m.Files[0].URL, p.Revision) {
				t.Errorf("q8_0: catalog %+v, app %+v", p, m.Files[0])
			}
		}
	}
	if offered != 1 || other != 1 || len(f.Packages) != 2 {
		t.Errorf("%d offered, %d q8_0, %d packages", offered, other, len(f.Packages))
	}
	if f.Spec == "" || !strings.Contains(f.Spec, "/v0.9.8-mr3-acemusic/model_specs/magenta_realtime_3.json") {
		t.Errorf("spec link %q: it must name the release that has the spec", f.Spec)
	}
}
