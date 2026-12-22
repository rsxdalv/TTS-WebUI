package react_ui_backend

// The extension pages' management routes as the server mounts them: which port may change them, and the calls end
// to end. The installer's own tests are in package extui.

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/react_ui_backend/extui"
)

const (
	goodRecord = `{"id":"hello","name":"Hello","pkg":"tts_webui_extension.hello",
		"ext":{"run":{"url":"/tts_webui_extension.hello/run"},"priv":{"url":"/api/go-data/privileges","method":"GET"}},
		"permissions":{"host":["history.add"],"logic":["ext.call"]}}`
	goodPage  = `{"schema":1,"id":"hello","title":"Hello"}`
	goodLogic = `tts.define({fns:{}})`
)

// builtFolder writes a page folder (the files of a build) and returns its absolute path.
func builtFolder(t *testing.T, files map[string]string) string {
	t.Helper()
	dir := t.TempDir()
	for name, body := range files {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return dir
}

func goodFolder(t *testing.T) string {
	return builtFolder(t, map[string]string{"extension.json": goodRecord, "page.json": goodPage, "logic.js": goodLogic, "README.md": "not copied"})
}

// ---------------------------------------------------------------- the routes

func manageHandler(t *testing.T, mode PrivilegedMode) (http.Handler, string) {
	t.Helper()
	root := exportFixture(t)
	h, err := NewHandler(Config{Root: root, Port: testPort, Routes: routes(t, "ext-page-manage"), Privileged: mode, ControlPort: 7999})
	if err != nil {
		t.Fatal(err)
	}
	return h, root
}

func pagesCall(h http.Handler, method, target, body string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, target, strings.NewReader(body))
	req.Host = "127.0.0.1:" + strconv.Itoa(testPort)
	req.RemoteAddr = "127.0.0.1:50000"
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func TestExtPagesRoutesAreForTheControlPort(t *testing.T) {
	h, _ := manageHandler(t, PrivilegedBlocked) // the normal port
	if rec := pagesCall(h, "GET", "/api/go-data/ext-pages", ""); rec.Code != 200 {
		t.Errorf("the list on the normal port: %d", rec.Code)
	}
	for _, target := range []string{"/api/go-data/ext-pages/preview", "/api/go-data/ext-pages/install", "/api/go-data/ext-pages/remove"} {
		if rec := pagesCall(h, "POST", target, `{"dir":"/x","id":"hello"}`); rec.Code != http.StatusForbidden {
			t.Errorf("%s on the normal port: %d, want 403", target, rec.Code)
		}
	}
}

func TestExtPagesRoutesPreviewInstallRemove(t *testing.T) {
	h, root := manageHandler(t, PrivilegedOpen) // the control port
	src := goodFolder(t)
	body, _ := json.Marshal(map[string]string{"dir": src})

	rec := pagesCall(h, "POST", "/api/go-data/ext-pages/preview", string(body))
	var pv extui.ExtPagePreview
	if err := json.Unmarshal(rec.Body.Bytes(), &pv); err != nil || rec.Code != 200 || !pv.OK || pv.Digest == "" {
		t.Fatalf("preview: %d %s", rec.Code, rec.Body)
	}
	if rec := pagesCall(h, "POST", "/api/go-data/ext-pages/install", string(body)); rec.Code != 400 {
		t.Errorf("install without the digest: %d, want 400", rec.Code)
	}
	body, _ = json.Marshal(map[string]string{"dir": src, "digest": pv.Digest})
	if rec := pagesCall(h, "POST", "/api/go-data/ext-pages/install", string(body)); rec.Code != 200 {
		t.Fatalf("install: %d %s", rec.Code, rec.Body)
	}
	var list struct {
		Pages []extui.ExtPageInfo `json:"pages"`
	}
	rec = pagesCall(h, "GET", "/api/go-data/ext-pages", "")
	if err := json.Unmarshal(rec.Body.Bytes(), &list); err != nil || len(list.Pages) != 1 || list.Pages[0].ID != "hello" {
		t.Fatalf("list: %s", rec.Body)
	}
	if _, err := os.Stat(filepath.Join(root, extui.ExtPagesDir, "hello", "page.json")); err != nil {
		t.Error(err)
	}
	if rec := pagesCall(h, "POST", "/api/go-data/ext-pages/remove", `{"id":"hello"}`); rec.Code != 200 {
		t.Errorf("remove: %d %s", rec.Code, rec.Body)
	}
	if rec := pagesCall(h, "POST", "/api/go-data/ext-pages/remove", `{"id":"hello"}`); rec.Code != 404 {
		t.Errorf("remove again: %d, want 404", rec.Code)
	}
	if rec := pagesCall(h, "POST", "/api/go-data/ext-pages/remove", `{"id":"../../x"}`); rec.Code != 400 {
		t.Errorf("remove with a bad id: %d, want 400", rec.Code)
	}
	if rec := pagesCall(h, "POST", "/api/go-data/ext-pages/preview", `{"dir":"relative"}`); rec.Code != 400 {
		t.Errorf("preview with a relative dir: %d, want 400", rec.Code)
	}
}
