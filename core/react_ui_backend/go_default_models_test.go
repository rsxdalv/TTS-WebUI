package react_ui_backend

import (
	"crypto/sha1"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
)

// The shipped list: every entry that has "default_models" passes the checks (else the page would silently leave it
// out).
func TestDefaultModelsOfTheAppListAreValid(t *testing.T) {
	raw, err := os.ReadFile("../../extensions.json")
	if err != nil {
		t.Fatal(err)
	}
	var doc struct {
		Groups map[string][]defaultEngine `json:"tabsInGroups"`
	}
	if err := json.Unmarshal(raw, &doc); err != nil {
		t.Fatal(err)
	}
	listed := 0
	for _, entries := range doc.Groups {
		for _, e := range entries {
			if e.Models == nil {
				continue
			}
			listed++
			required := 0
			for _, m := range e.Models {
				if err := m.check(); err != nil {
					t.Errorf("%s: %v", e.Package, err)
				}
				if m.Size <= 0 {
					t.Errorf("%s: %s has no size", e.Package, m.Repo)
				}
				if !m.Optional {
					required++
				}
			}
			if required == 0 {
				t.Errorf("%s: every model is optional", e.Package)
			}
		}
	}
	loaded, err := loadDefaultModels("../..")
	if err != nil || len(loaded) != listed || listed == 0 {
		t.Fatalf("loaded %d of %d engines: %v", len(loaded), listed, err)
	}
}

// checksumHub lists files with their checksums, as the Hub does with ?blobs=true: names ending in ".bin" as LFS.
type checksumHub struct {
	mu      sync.Mutex
	files   map[string]string
	served  map[string]string // what resolve answers instead, for a bad download
	fetched []string
}

func gitBlob(body string) string {
	sum := sha1.Sum([]byte(fmt.Sprintf("blob %d\x00%s", len(body), body)))
	return hex.EncodeToString(sum[:])
}

func lfsSum(body string) string {
	sum := sha256.Sum256([]byte(body))
	return hex.EncodeToString(sum[:])
}

func (h *checksumHub) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if strings.HasPrefix(r.URL.Path, "/api/models/") {
		var sib []map[string]any
		for name, body := range h.files {
			s := map[string]any{"rfilename": name, "size": len(body), "blobId": gitBlob(body)}
			if strings.HasSuffix(name, ".bin") {
				s["lfs"] = map[string]any{"sha256": lfsSum(body)}
			}
			sib = append(sib, s)
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"sha": hubTestSHA, "siblings": sib})
		return
	}
	_, name, ok := strings.Cut(r.URL.Path, "/resolve/"+hubTestSHA+"/")
	body, have := h.files[name]
	if !ok || !have {
		http.NotFound(w, r)
		return
	}
	h.fetched = append(h.fetched, name)
	if other, bad := h.served[name]; bad {
		body = other
	}
	_, _ = w.Write([]byte(body))
}

const defaultsTestCatalog = `{"tabsInGroups": {
	"text-to-speech": [
		{"package_name": "eng.cache", "name": "Cache", "default_models": [
			{"repo": "org/model", "size": 16, "files": ["config.json", "sub/weights.bin"]},
			{"repo": "org/model", "label": "Extra", "optional": true, "size": 3, "files": ["extra.bin"]}
		]},
		{"package_name": "eng.dir", "name": "Dir", "default_models": [
			{"repo": "org/model", "dir": "data/models/dir/sub", "size": 16, "files": ["config.json", "sub/weights.bin"]}
		], "default_models_note": "a note"},
		{"package_name": "eng.xdg", "name": "XDG", "default_models": [
			{"repo": "org/model", "xdg_dir": "suno/bark_v0", "size": 3, "files": ["extra.bin"]}
		]},
		{"package_name": "eng.gone", "name": "Gone", "default_models": [
			{"repo": "org/model", "size": 1, "files": ["config.json", "not-there.bin"]}
		]},
		{"package_name": "eng.outside", "name": "Outside", "default_models": [
			{"repo": "org/model", "dir": "data/../..", "size": 1, "files": ["config.json"]}
		]},
		{"package_name": "eng.plain", "name": "No list"}
	]
}}`

type defaultsFixture struct {
	root string
	hub  *checksumHub
	h    http.Handler
}

func newDefaultsFixture(t *testing.T) defaultsFixture {
	t.Helper()
	hub := &checksumHub{files: map[string]string{"config.json": `{"a":1}`, "sub/weights.bin": "012345678", "extra.bin": "xyz"}}
	srv := httptest.NewServer(hub)
	t.Cleanup(srv.Close)
	root := t.TempDir()
	writeTestFile(t, filepath.Join(root, "extensions.json"), defaultsTestCatalog)
	env := []string{"HF_ENDPOINT=" + srv.URL, "HF_HOME=" + filepath.Join(root, "hf"), "XDG_CACHE_HOME=xdg"}
	return defaultsFixture{root, hub, newModelDownload(root, func(string) []string { return env }, srv.Client())}
}

func writeTestFile(t *testing.T, p, body string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(p, []byte(body), 0o644); err != nil {
		t.Fatal(err)
	}
}

func (f defaultsFixture) post(body string) (status int, ok bool, output string) {
	req := httptest.NewRequest(http.MethodPost, "/api/go-data/default-models/download", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	f.h.ServeHTTP(rec, req)
	return rec.Code, strings.Contains(rec.Body.String(), `{"done":true,"ok":true}`), rec.Body.String()
}

// states is "package: state state" for every listed engine.
func (f defaultsFixture) states(t *testing.T) map[string]string {
	t.Helper()
	rec := httptest.NewRecorder()
	f.h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/go-data/default-models", nil))
	var answer struct {
		Engines []defaultEngineRow `json:"engines"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &answer); err != nil {
		t.Fatal(err, rec.Body.String())
	}
	out := map[string]string{}
	for _, e := range answer.Engines {
		var s []string
		for _, m := range e.Models {
			s = append(s, m.State)
		}
		out[e.Package] = strings.Join(s, " ")
	}
	return out
}

func wantFile(t *testing.T, p, body string) {
	t.Helper()
	got, err := os.ReadFile(p)
	if err != nil || string(got) != body {
		t.Fatalf("%s: %q, %v", p, got, err)
	}
}

func testCacheDownload(t *testing.T, links bool) {
	f := newDefaultsFixture(t)
	if !links {
		symlink = func(string, string) error { return errors.New("no links here") }
		t.Cleanup(func() { symlink = os.Symlink })
	}
	if got := f.states(t); got["eng.cache"] != "missing missing" || got["eng.outside"] != "" || len(got) != 4 {
		t.Fatalf("before: %v", got)
	}
	status, ok, out := f.post(`{"package_name":"eng.cache"}`)
	if status != 200 || !ok {
		t.Fatalf("%d %s", status, out)
	}
	repo := filepath.Join(f.root, "hf", "hub", "models--org--model")
	wantFile(t, filepath.Join(repo, "refs", "main"), hubTestSHA)
	snapshot := filepath.Join(repo, "snapshots", hubTestSHA)
	wantFile(t, filepath.Join(snapshot, "config.json"), `{"a":1}`)
	wantFile(t, filepath.Join(snapshot, "sub", "weights.bin"), "012345678")
	if _, err := os.Stat(filepath.Join(snapshot, "extra.bin")); err == nil {
		t.Fatal("an optional model was downloaded without being asked for")
	}
	if links {
		wantFile(t, filepath.Join(repo, "blobs", gitBlob(`{"a":1}`)), `{"a":1}`)
		wantFile(t, filepath.Join(repo, "blobs", lfsSum("012345678")), "012345678")
	}
	if left, _ := filepath.Glob(filepath.Join(repo, "blobs", "*.incomplete")); len(left) != 0 {
		t.Fatalf("partial files left: %v", left)
	}
	if got := f.states(t)["eng.cache"]; got != "downloaded missing" {
		t.Fatalf("after: %q", got)
	}
	// Asked for again, with the optional one: only that is fetched.
	f.hub.fetched = nil
	if _, ok, out := f.post(`{"package_name":"eng.cache","models":[1,0,1]}`); !ok {
		t.Fatal(out)
	}
	if strings.Join(f.hub.fetched, ",") != "extra.bin" {
		t.Fatalf("fetched %v", f.hub.fetched)
	}
	if got := f.states(t)["eng.cache"]; got != "downloaded downloaded" {
		t.Fatalf("after the optional one: %q", got)
	}
}

func TestDefaultModelsGoIntoTheHubCache(t *testing.T) { testCacheDownload(t, true) }

func TestDefaultModelsGoIntoTheHubCacheWithoutLinks(t *testing.T) { testCacheDownload(t, false) }

// An engine fetched a file of an older revision; downloading more moves refs/main on. The file is still found.
func TestDefaultModelsKeepEarlierFilesWhenTheRevisionMoves(t *testing.T) {
	f := newDefaultsFixture(t)
	repo := filepath.Join(f.root, "hf", "hub", "models--org--model")
	old := strings.Repeat("a", 40)
	writeTestFile(t, filepath.Join(repo, "blobs", lfsSum("xyz")), "xyz")
	writeTestFile(t, filepath.Join(repo, "snapshots", old, "extra.bin"), "xyz")
	writeTestFile(t, filepath.Join(repo, "refs", "main"), old)
	if _, ok, out := f.post(`{"package_name":"eng.cache"}`); !ok {
		t.Fatal(out)
	}
	wantFile(t, filepath.Join(repo, "snapshots", hubTestSHA, "extra.bin"), "xyz")
	if got := f.states(t)["eng.cache"]; got != "downloaded downloaded" {
		t.Fatal(got)
	}
}

func TestDefaultModelFolderAppearsOnlyWhenComplete(t *testing.T) {
	f := newDefaultsFixture(t)
	f.hub.served = map[string]string{"sub/weights.bin": "876543210"} // the right size, other content
	folder := filepath.Join(f.root, "data", "models", "dir", "sub")
	_, ok, out := f.post(`{"package_name":"eng.dir"}`)
	if ok || !strings.Contains(out, "checksum") {
		t.Fatal(out)
	}
	if _, err := os.Stat(folder); err == nil {
		t.Fatal("the model folder appeared although the download failed")
	}
	staging := stagingFolder(folder)
	if _, err := os.Stat(filepath.Join(staging, "sub", "weights.bin")); err == nil {
		t.Fatal("a file with a bad checksum was kept")
	}
	f.hub.served, f.hub.fetched = nil, nil
	if _, ok, out := f.post(`{"package_name":"eng.dir"}`); !ok {
		t.Fatal(out)
	}
	wantFile(t, filepath.Join(folder, "config.json"), `{"a":1}`)
	wantFile(t, filepath.Join(folder, "sub", "weights.bin"), "012345678")
	if _, err := os.Stat(staging); err == nil {
		t.Fatal("the staging folder was left")
	}
	if got := f.states(t)["eng.dir"]; got != "downloaded" {
		t.Fatal(got)
	}
	// A folder the engine half filled: only what is wrong or missing is fetched, in place.
	writeTestFile(t, filepath.Join(folder, "config.json"), "cut")
	f.hub.fetched = nil
	if _, ok, out := f.post(`{"package_name":"eng.dir"}`); !ok || strings.Join(f.hub.fetched, ",") != "config.json" {
		t.Fatal(f.hub.fetched, out)
	}
	wantFile(t, filepath.Join(folder, "config.json"), `{"a":1}`)
}

func TestDefaultModelsUnderTheXDGCache(t *testing.T) {
	f := newDefaultsFixture(t)
	if _, ok, out := f.post(`{"package_name":"eng.xdg"}`); !ok {
		t.Fatal(out)
	}
	wantFile(t, filepath.Join(f.root, "xdg", "suno", "bark_v0", "extra.bin"), "xyz")
}

func TestDefaultModelsFileThatIsGoneStopsBeforeAnyDownload(t *testing.T) {
	f := newDefaultsFixture(t)
	_, ok, out := f.post(`{"package_name":"eng.gone"}`)
	if ok || !strings.Contains(out, "not-there.bin") || len(f.hub.fetched) != 0 {
		t.Fatal(f.hub.fetched, out)
	}
}

func TestDefaultModelsChecksTheRequest(t *testing.T) {
	f := newDefaultsFixture(t)
	for body, want := range map[string]int{
		`{"package_name":"eng.nothing"}`:                 404,
		`{"package_name":"eng.plain"}`:                   404,
		`{"package_name":"eng.outside"}`:                 404,
		`{"package_name":"eng.cache","models":[2]}`:      400,
		`{"package_name":"eng.cache","models":[-1]}`:     400,
		`{"package_name":"eng.cache","repo":"org/x"}`:    400,
		`{"package_name":"eng.cache","files":["a.bin"]}`: 400,
		`[]`: 400,
	} {
		if status, _, out := f.post(body); status != want {
			t.Errorf("%s: %d, want %d: %s", body, status, want, out)
		}
	}
	if len(f.hub.fetched) != 0 {
		t.Fatalf("fetched %v", f.hub.fetched)
	}
}
