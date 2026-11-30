package react_ui_backend

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// extRoot makes an install root with one module "hello" and a secret file outside it.
func extRoot(t *testing.T, list string) string {
	t.Helper()
	root := t.TempDir()
	dir := filepath.Join(root, "extensions-ui", "hello")
	if err := os.MkdirAll(filepath.Join(dir, "sub"), 0o755); err != nil {
		t.Fatal(err)
	}
	for name, body := range map[string]string{
		"index.js":     "export function register(){}",
		"style.css":    "a{}",
		"sub/more.js":  "export const x=1",
		".hidden.js":   "no",
		"notes.txt":    "no",
		"../secret.js": "secret",
	} {
		p := filepath.Join(dir, filepath.FromSlash(name))
		if err := os.WriteFile(p, []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	if list != "" {
		if err := os.WriteFile(filepath.Join(root, ExtModulesFile), []byte(list), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return root
}

const goodList = `{"modules":[{"id":"hello","name":"Hello","dir":"extensions-ui/hello","entry":"index.js","css":["style.css"],"host_api":1,"build":"ab12"}]}`

func extGet(h http.Handler, url string) *httptest.ResponseRecorder {
	// The claim's patterns are mounted on a mux, so the path values are set the way the mux would.
	mux := http.NewServeMux()
	mux.Handle("GET /ext-ui/manifest.json", h)
	mux.Handle("GET /ext-ui/files/{id}/{path...}", h)
	w := httptest.NewRecorder()
	mux.ServeHTTP(w, httptest.NewRequest(http.MethodGet, url, nil))
	return w
}

func TestExtModulesManifest(t *testing.T) {
	h := newExtModules(extRoot(t, goodList))
	w := extGet(h, "/ext-ui/manifest.json")
	if w.Code != 200 {
		t.Fatalf("status %d", w.Code)
	}
	var m struct {
		Modules []struct {
			ID, URL string
			CSS     []string
			HostAPI int
			Build   string
		} `json:"modules"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &m); err != nil {
		t.Fatal(err)
	}
	if len(m.Modules) != 1 || m.Modules[0].ID != "hello" || m.Modules[0].HostAPI != 1 || m.Modules[0].Build != "ab12" {
		t.Fatalf("manifest: %s", w.Body)
	}
	if !strings.HasPrefix(m.Modules[0].URL, "/ext-ui/files/hello/index.js?v=") || len(m.Modules[0].CSS) != 1 {
		t.Fatalf("urls: %s", w.Body)
	}
}

func TestExtModulesNoFileIsEmptyList(t *testing.T) {
	w := extGet(newExtModules(extRoot(t, "")), "/ext-ui/manifest.json")
	if w.Code != 200 || strings.TrimSpace(w.Body.String()) != `{"modules":[],"frames":[]}` {
		t.Fatalf("%d %q", w.Code, w.Body)
	}
}

func TestExtModulesBadEntriesAreLeftOut(t *testing.T) {
	list := `{"modules":[
	  {"id":"Bad Id","dir":"extensions-ui/hello","entry":"index.js"},
	  {"id":"up","dir":"../outside","entry":"index.js"},
	  {"id":"abs","dir":"C:/Windows","entry":"index.js"},
	  {"id":"noentry","dir":"extensions-ui/hello","entry":"missing.js"},
	  {"id":"txt","dir":"extensions-ui/hello","entry":"notes.txt"},
	  {"id":"dotseg","dir":"extensions-ui/hello","entry":"sub/../index.js"},
	  {"id":"ok","dir":"extensions-ui/hello","entry":"index.js","host_api":1},
	  {"id":"ok","dir":"extensions-ui/hello","entry":"index.js","host_api":1}]}`
	w := extGet(newExtModules(extRoot(t, list)), "/ext-ui/manifest.json")
	var m struct{ Modules []struct{ ID string } }
	_ = json.Unmarshal(w.Body.Bytes(), &m)
	if len(m.Modules) != 1 || m.Modules[0].ID != "ok" {
		t.Fatalf("only one valid entry expected: %s", w.Body)
	}
}

func TestExtModulesServeFiles(t *testing.T) {
	h := newExtModules(extRoot(t, goodList))
	for _, c := range []struct {
		url  string
		code int
		ct   string
	}{
		{"/ext-ui/files/hello/index.js?v=1", 200, "text/javascript"},
		{"/ext-ui/files/hello/style.css", 200, "text/css"},
		{"/ext-ui/files/hello/sub/more.js", 200, "text/javascript"},
		{"/ext-ui/files/hello/.hidden.js", 404, ""},
		{"/ext-ui/files/hello/notes.txt", 404, ""},
		// the mux itself cleans a dot segment with a redirect; nothing is served
		{"/ext-ui/files/hello/../secret.js", 307, ""},
		{"/ext-ui/files/hello/%2e%2e/secret.js", 404, ""},
		{"/ext-ui/files/hello/sub%2f..%2f..%2fsecret.js", 404, ""},
		{"/ext-ui/files/hello/missing.js", 404, ""},
		{"/ext-ui/files/nobody/index.js", 404, ""},
		{"/ext-ui/files/Hello/index.js", 404, ""},
	} {
		w := extGet(h, c.url)
		if w.Code != c.code {
			t.Errorf("%s: status %d, want %d", c.url, w.Code, c.code)
			continue
		}
		if c.ct != "" && !strings.HasPrefix(w.Header().Get("Content-Type"), c.ct) {
			t.Errorf("%s: content type %q", c.url, w.Header().Get("Content-Type"))
		}
		if c.code == 200 && w.Header().Get("X-Content-Type-Options") != "nosniff" {
			t.Errorf("%s: no nosniff", c.url)
		}
	}
}

func TestExtModulesSymlinkOutOfRootIsRefused(t *testing.T) {
	root := extRoot(t, "")
	outside := t.TempDir()
	if err := os.WriteFile(filepath.Join(outside, "index.js"), []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	link := filepath.Join(root, "extensions-ui", "evil")
	if err := os.Symlink(outside, link); err != nil {
		t.Skip("cannot make a symlink here:", err)
	}
	list := `{"modules":[{"id":"evil","dir":"extensions-ui/evil","entry":"index.js","host_api":1}]}`
	if err := os.WriteFile(filepath.Join(root, ExtModulesFile), []byte(list), 0o644); err != nil {
		t.Fatal(err)
	}
	w := extGet(newExtModules(root), "/ext-ui/manifest.json")
	if !strings.Contains(w.Body.String(), `"modules":[]`) {
		t.Fatalf("a module outside the root must not be listed: %s", w.Body)
	}
	if w := extGet(newExtModules(root), "/ext-ui/files/evil/index.js"); w.Code != 404 {
		t.Fatalf("served a file outside the root: %d", w.Code)
	}
}
