package react_ui_backend

import (
	"bufio"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
)

const hubTestSHA = "0123456789abcdef0123456789abcdef01234567"

// fakeHub answers the two Hub calls the downloader makes and records them.
type fakeHub struct {
	mu       sync.Mutex
	files    map[string]string // name -> body
	listing  []map[string]any  // overrides the listing when set
	status   int               // answer for the listing, 0 = 200
	seen     []string          // "path|authorization"
	resolves int
}

func (h *fakeHub) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	h.mu.Lock()
	h.seen = append(h.seen, r.URL.Path+"|"+r.Header.Get("Authorization"))
	h.mu.Unlock()
	switch {
	case strings.HasPrefix(r.URL.Path, "/api/models/"):
		if h.status != 0 {
			http.Error(w, "no", h.status)
			return
		}
		sib := h.listing
		if sib == nil {
			for name, body := range h.files {
				sib = append(sib, map[string]any{"rfilename": name, "size": len(body)})
			}
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"sha": hubTestSHA, "siblings": sib})
	case strings.Contains(r.URL.Path, "/resolve/"+hubTestSHA+"/"):
		h.mu.Lock()
		h.resolves++
		h.mu.Unlock()
		name := r.URL.Path[strings.Index(r.URL.Path, "/resolve/"+hubTestSHA+"/")+len("/resolve/"+hubTestSHA+"/"):]
		body, ok := h.files[name]
		if !ok {
			http.NotFound(w, r)
			return
		}
		_, _ = w.Write([]byte(body))
	default:
		http.NotFound(w, r)
	}
}

type dlResult struct {
	status int
	lines  []string
	done   map[string]any
	last   map[string]any
}

func postDownload(t *testing.T, h http.Handler, host, contentType, body string) dlResult {
	t.Helper()
	req := httptest.NewRequest(http.MethodPost, "/api/go-data/model-download", strings.NewReader(body))
	req.Host = host
	if contentType != "" {
		req.Header.Set("Content-Type", contentType)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	res := dlResult{status: rec.Code}
	sc := bufio.NewScanner(rec.Body)
	sc.Buffer(make([]byte, 1<<20), 1<<20)
	for sc.Scan() {
		var m map[string]any
		if json.Unmarshal(sc.Bytes(), &m) != nil {
			continue
		}
		if l, ok := m["line"].(string); ok {
			res.lines = append(res.lines, l)
		}
		if _, ok := m["done"]; ok {
			res.done = m
		}
		res.last = m
	}
	return res
}

func newDownloadFixture(t *testing.T, hub *fakeHub) (root string, h http.Handler) {
	t.Helper()
	srv := httptest.NewServer(hub)
	t.Cleanup(srv.Close)
	root = t.TempDir()
	h = newModelDownload(root, func(string) []string { return []string{"HF_ENDPOINT=" + srv.URL} }, srv.Client())
	return root, h
}

func TestModelDownloadFilesTakesOnlyTheNamedOnes(t *testing.T) {
	hub := &fakeHub{files: map[string]string{"model.safetensors": "abc", "model.ckpt": "def", "sub/big.bin": "ghi"}}
	root, h := newDownloadFixture(t, hub)
	res := postDownload(t, h, "127.0.0.1:7770", "application/json", `{"model_type":"stable-audio","repo":"a/b","files":["model.safetensors"]}`)
	if res.status != 200 || res.done == nil || res.done["ok"] != true {
		t.Fatalf("status %d done %v lines %v", res.status, res.done, res.lines)
	}
	dest := filepath.Join(root, "data", "models", "stable-audio", "a__b")
	if _, err := os.Stat(filepath.Join(dest, "model.safetensors")); err != nil {
		t.Fatal(err)
	}
	for _, other := range []string{"sub/big.bin"} {
		if _, err := os.Stat(filepath.Join(dest, filepath.FromSlash(other))); err == nil {
			t.Fatalf("%s was downloaded", other)
		}
	}
	// The same as one comma-separated string.
	res = postDownload(t, h, "127.0.0.1:7770", "application/json", `{"model_type":"stable-audio","repo":"a/b","files":"model.safetensors, model.ckpt"}`)
	if res.done == nil || res.done["ok"] != true {
		t.Fatalf("string form: %v %v", res.done, res.lines)
	}
	if _, err := os.Stat(filepath.Join(dest, "model.ckpt")); err != nil {
		t.Fatal(err)
	}
	// A name the repository does not have is an error, and an unsafe name is refused before anything is fetched.
	res = postDownload(t, h, "127.0.0.1:7770", "application/json", `{"repo":"a/b","files":["nope.bin"]}`)
	if res.done == nil || res.done["ok"] != false {
		t.Fatalf("missing file: %v %v", res.done, res.lines)
	}
	if res := postDownload(t, h, "127.0.0.1:7770", "application/json", `{"repo":"a/b","files":["../x"]}`); res.status != 400 {
		t.Fatalf("unsafe name: status %d", res.status)
	}
}

func TestModelDownloadWritesTheRepoUnderDataModels(t *testing.T) {
	hub := &fakeHub{files: map[string]string{"config.json": `{"a":1}`, "sub/dir/weights.bin": "0123456789"}}
	root, h := newDownloadFixture(t, hub)
	res := postDownload(t, h, "127.0.0.1:7770", "application/json", `{"model_type":"whisper","repo":"openai/whisper-small","token":"hf_secret"}`)
	if res.status != 200 || res.done == nil || res.done["ok"] != true {
		t.Fatalf("status %d done %v lines %v", res.status, res.done, res.lines)
	}
	if res.done["path"] != "data/models/whisper/openai__whisper-small" {
		t.Fatalf("path %v", res.done["path"])
	}
	dest := filepath.Join(root, "data", "models", "whisper", "openai__whisper-small")
	for name, want := range hub.files {
		got, err := os.ReadFile(filepath.Join(dest, filepath.FromSlash(name)))
		if err != nil || string(got) != want {
			t.Fatalf("%s: %q, %v", name, got, err)
		}
	}
	if left, _ := filepath.Glob(filepath.Join(dest, "*.part")); len(left) != 0 {
		t.Fatalf("partial files left: %v", left)
	}
	// Files come from the revision the listing named, and the token went along.
	for _, s := range hub.seen {
		if !strings.HasSuffix(s, "|Bearer hf_secret") {
			t.Fatalf("a request went without the token: %s", s)
		}
	}
	// The token is in no line of the answer.
	for _, l := range res.lines {
		if strings.Contains(l, "hf_secret") {
			t.Fatalf("the token is in the output: %q", l)
		}
	}
}

func TestModelDownloadWithoutATypeAndWithoutAToken(t *testing.T) {
	hub := &fakeHub{files: map[string]string{"a.txt": "x"}}
	root, h := newDownloadFixture(t, hub)
	res := postDownload(t, h, "localhost:7770", "application/json", `{"model_type":"","repo":"gpt2","token":""}`)
	if res.done == nil || res.done["ok"] != true || res.done["path"] != "data/models/gpt2" {
		t.Fatalf("%v %v", res.done, res.lines)
	}
	if _, err := os.Stat(filepath.Join(root, "data", "models", "gpt2", "a.txt")); err != nil {
		t.Fatal(err)
	}
	for _, s := range hub.seen {
		if !strings.HasSuffix(s, "|") {
			t.Fatalf("an Authorization header went out without a token: %s", s)
		}
	}
}

func TestModelDownloadKeepsAFileThatIsAlreadyThere(t *testing.T) {
	hub := &fakeHub{files: map[string]string{"a.txt": "hello"}}
	root, h := newDownloadFixture(t, hub)
	dest := filepath.Join(root, "data", "models", "t", "org__m")
	if err := os.MkdirAll(dest, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dest, "a.txt"), []byte("HELLO"), 0o644); err != nil { // same size
		t.Fatal(err)
	}
	res := postDownload(t, h, "127.0.0.1:1", "application/json", `{"model_type":"t","repo":"org/m","token":""}`)
	if res.done == nil || res.done["ok"] != true || hub.resolves != 0 {
		t.Fatalf("done %v resolves %d", res.done, hub.resolves)
	}
	if b, _ := os.ReadFile(filepath.Join(dest, "a.txt")); string(b) != "HELLO" {
		t.Fatalf("the file was replaced: %q", b)
	}
}

// A hostile listing must not write outside the model folder.
func TestModelDownloadRefusesUnsafeFileNames(t *testing.T) {
	for _, bad := range []string{"../evil.txt", "a/../../evil.txt", "/abs.txt", `..\evil.txt`, "C:/evil.txt", "a//b", "./x", ""} {
		hub := &fakeHub{files: map[string]string{}, listing: []map[string]any{
			{"rfilename": "fine.txt", "size": 1}, {"rfilename": bad, "size": 1},
		}}
		root, h := newDownloadFixture(t, hub)
		res := postDownload(t, h, "127.0.0.1:1", "application/json", `{"model_type":"t","repo":"org/m","token":""}`)
		if res.done == nil || res.done["ok"] != false {
			t.Fatalf("%q: not refused: %v %v", bad, res.done, res.lines)
		}
		if hub.resolves != 0 {
			t.Fatalf("%q: something was fetched before the listing was checked", bad)
		}
		var written []string
		_ = filepath.Walk(root, func(p string, info os.FileInfo, err error) error {
			if err == nil && !info.IsDir() {
				written = append(written, p)
			}
			return nil
		})
		if len(written) != 0 {
			t.Fatalf("%q: files written: %v", bad, written)
		}
	}
}

func TestModelDownloadChecksTheRequest(t *testing.T) {
	hub := &fakeHub{files: map[string]string{"a": "x"}}
	_, h := newDownloadFixture(t, hub)
	ok := `{"model_type":"t","repo":"org/m","token":""}`
	cases := []struct {
		name, host, ct, body string
		want                 int
	}{
		{"not JSON", "127.0.0.1:1", "text/plain", ok, 415},
		{"unknown field", "127.0.0.1:1", "application/json", `{"model_type":"t","repo":"org/m","token":"","path":"/etc"}`, 400},
		{"repo traversal", "127.0.0.1:1", "application/json", `{"model_type":"t","repo":"../x","token":""}`, 400},
		{"repo with a scheme", "127.0.0.1:1", "application/json", `{"model_type":"t","repo":"https://evil/x","token":""}`, 400},
		{"three segments", "127.0.0.1:1", "application/json", `{"model_type":"t","repo":"a/b/c","token":""}`, 400},
		{"type traversal", "127.0.0.1:1", "application/json", `{"model_type":"../../x","repo":"org/m","token":""}`, 400},
		{"type with a separator", "127.0.0.1:1", "application/json", `{"model_type":"a/b","repo":"org/m","token":""}`, 400},
		{"token with a newline", "127.0.0.1:1", "application/json", `{"model_type":"t","repo":"org/m","token":"a\nb"}`, 400},
		{"not an object", "127.0.0.1:1", "application/json", `[]`, 400},
	}
	for _, c := range cases {
		if res := postDownload(t, h, c.host, c.ct, c.body); res.status != c.want {
			t.Errorf("%s: status %d, want %d", c.name, res.status, c.want)
		}
	}
	if len(hub.seen) != 0 {
		t.Fatalf("the Hub was called for a refused request: %v", hub.seen)
	}
}

func TestModelDownloadSaysWhyTheHubRefused(t *testing.T) {
	for status, want := range map[int]string{401: "token", 403: "token", 404: "not found"} {
		hub := &fakeHub{status: status}
		_, h := newDownloadFixture(t, hub)
		res := postDownload(t, h, "127.0.0.1:1", "application/json", `{"model_type":"t","repo":"org/m","token":""}`)
		if res.done == nil || res.done["ok"] != false || !strings.Contains(strings.Join(res.lines, " "), want) {
			t.Errorf("%d: %v %v", status, res.done, res.lines)
		}
	}
}

func TestModelDownloadRefusesATruncatedFile(t *testing.T) {
	hub := &fakeHub{files: map[string]string{"a.bin": "abc"}, listing: []map[string]any{{"rfilename": "a.bin", "size": 99}}}
	root, h := newDownloadFixture(t, hub)
	res := postDownload(t, h, "127.0.0.1:1", "application/json", `{"model_type":"t","repo":"org/m","token":""}`)
	if res.done == nil || res.done["ok"] != false {
		t.Fatalf("%v %v", res.done, res.lines)
	}
	dest := filepath.Join(root, "data", "models", "t", "org__m")
	if entries, _ := os.ReadDir(dest); len(entries) != 0 {
		t.Fatalf("a bad file was kept: %v", entries)
	}
}

func TestModelDownloadEndpointMustBeHTTP(t *testing.T) {
	for _, bad := range []string{"file:///etc", "ftp://x", "https://user:pw@x", "javascript:1", "https://x?a=b"} {
		if _, err := hubEndpoint([]string{"HF_ENDPOINT=" + bad}); err == nil {
			t.Errorf("%q was accepted", bad)
		}
	}
	if e, err := hubEndpoint([]string{"HF_ENDPOINT=https://hf-mirror.example/"}); err != nil || e != "https://hf-mirror.example" {
		t.Errorf("%q %v", e, err)
	}
	if e, _ := hubEndpoint(nil); e != "https://huggingface.co" {
		t.Errorf("default %q", e)
	}
}

func TestModelFolderNameIsTheExtensionsOne(t *testing.T) {
	if got := modelFolderName("openai/whisper-small.en"); got != "openai__whisper-small_en" {
		t.Fatal(got)
	}
}
