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

// frameRoot makes an install root with the frame "ui" (and a file outside it), then writes the list.
func frameRoot(t *testing.T, list string) string {
	t.Helper()
	root := t.TempDir()
	dir := filepath.Join(root, "extensions-ui", "ui")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	for name, body := range map[string]string{
		"index.html":   "<p>hi</p><script>window.x=1</script>",
		"page.js":      "no",
		".hidden.html": "no",
		"../out.html":  "secret",
	} {
		if err := os.WriteFile(filepath.Join(dir, filepath.FromSlash(name)), []byte(body), 0o644); err != nil {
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

func frameGet(h http.Handler, url string) *httptest.ResponseRecorder {
	mux := http.NewServeMux()
	mux.Handle("GET /ext-ui/manifest.json", h)
	mux.Handle("GET /ext-ui/frames/{id}", h)
	w := httptest.NewRecorder()
	mux.ServeHTTP(w, httptest.NewRequest(http.MethodGet, url, nil))
	return w
}

type frameManifest struct {
	Modules []struct{ ID string } `json:"modules"`
	Frames  []struct {
		ID          string   `json:"id"`
		Name        string   `json:"name"`
		URL         string   `json:"url"`
		Permissions []string `json:"permissions"`
		Engine      string   `json:"engine"`
		Nav         *struct {
			Label string `json:"label"`
			Group string `json:"group"`
		} `json:"nav"`
	} `json:"frames"`
}

func frameList(t *testing.T, list string) frameManifest {
	t.Helper()
	w := frameGet(newExtModules(frameRoot(t, list)), "/ext-ui/manifest.json")
	if w.Code != 200 {
		t.Fatalf("status %d", w.Code)
	}
	var m frameManifest
	if err := json.Unmarshal(w.Body.Bytes(), &m); err != nil {
		t.Fatal(err)
	}
	return m
}

const goodFrame = `{"id":"ui","name":"My UI","dir":"extensions-ui/ui","entry":"index.html","permissions":["toast","engine","toast"],"engine":"tts_webui_extension.kokoro","nav":{"label":"My UI","group":"Tools"}}`

func TestExtFramesManifest(t *testing.T) {
	m := frameList(t, `{"frames":[`+goodFrame+`]}`)
	if len(m.Frames) != 1 {
		t.Fatalf("frames: %+v", m.Frames)
	}
	f := m.Frames[0]
	if f.ID != "ui" || f.Name != "My UI" || !strings.HasPrefix(f.URL, "/ext-ui/frames/ui?v=") {
		t.Errorf("frame: %+v", f)
	}
	if strings.Join(f.Permissions, ",") != "toast,engine" || f.Engine != "tts_webui_extension.kokoro" {
		t.Errorf("permissions or engine: %+v", f)
	}
	if f.Nav == nil || f.Nav.Label != "My UI" || f.Nav.Group != "Tools" {
		t.Errorf("nav: %+v", f.Nav)
	}
}

func TestExtFramesManifestIsAlwaysAList(t *testing.T) {
	w := frameGet(newExtModules(frameRoot(t, "")), "/ext-ui/manifest.json")
	if !strings.Contains(w.Body.String(), `"frames":[]`) || !strings.Contains(w.Body.String(), `"modules":[]`) {
		t.Errorf("no file should give two empty lists, got %s", w.Body.String())
	}
}

func TestExtFramesBadEntriesAreLeftOut(t *testing.T) {
	cases := map[string]string{
		"bad id":             `{"id":"../x","dir":"extensions-ui/ui","entry":"index.html","permissions":[]}`,
		"uppercase id":       `{"id":"UI","dir":"extensions-ui/ui","entry":"index.html","permissions":[]}`,
		"dir climbs":         `{"id":"a","dir":"../x","entry":"index.html","permissions":[]}`,
		"absolute dir":       `{"id":"a","dir":"/etc","entry":"index.html","permissions":[]}`,
		"entry is a script":  `{"id":"a","dir":"extensions-ui/ui","entry":"page.js","permissions":[]}`,
		"hidden entry":       `{"id":"a","dir":"extensions-ui/ui","entry":".hidden.html","permissions":[]}`,
		"entry climbs":       `{"id":"a","dir":"extensions-ui/ui","entry":"../out.html","permissions":[]}`,
		"missing entry":      `{"id":"a","dir":"extensions-ui/ui","entry":"none.html","permissions":[]}`,
		"unknown permission": `{"id":"a","dir":"extensions-ui/ui","entry":"index.html","permissions":["root"]}`,
		"engine, no package": `{"id":"a","dir":"extensions-ui/ui","entry":"index.html","permissions":["engine"]}`,
		"package, no engine": `{"id":"a","dir":"extensions-ui/ui","entry":"index.html","permissions":["toast"],"engine":"a.b"}`,
		"bare word package":  `{"id":"a","dir":"extensions-ui/ui","entry":"index.html","permissions":["engine"],"engine":"api"}`,
		"path-like package":  `{"id":"a","dir":"extensions-ui/ui","entry":"index.html","permissions":["engine"],"engine":"a.b/../../api"}`,
	}
	for name, entry := range cases {
		m := frameList(t, `{"frames":[`+entry+`,`+goodFrame+`]}`)
		if len(m.Frames) != 1 || m.Frames[0].ID != "ui" {
			t.Errorf("%s: want only the good frame, got %+v", name, m.Frames)
		}
	}
}

func TestExtFramesDuplicateIDKeepsTheFirst(t *testing.T) {
	m := frameList(t, `{"frames":[`+goodFrame+`,`+strings.Replace(goodFrame, `"My UI"`, `"Other"`, 1)+`]}`)
	if len(m.Frames) != 1 || m.Frames[0].Name != "My UI" {
		t.Errorf("got %+v", m.Frames)
	}
}

func TestExtFramesTooLargeIsLeftOut(t *testing.T) {
	root := frameRoot(t, `{"frames":[`+goodFrame+`]}`)
	big := make([]byte, maxFrameHTML+1)
	if err := os.WriteFile(filepath.Join(root, "extensions-ui", "ui", "index.html"), big, 0o644); err != nil {
		t.Fatal(err)
	}
	w := frameGet(newExtModules(root), "/ext-ui/manifest.json")
	if !strings.Contains(w.Body.String(), `"frames":[]`) {
		t.Errorf("a frame over the cap should not be listed: %s", w.Body.String())
	}
	if got := frameGet(newExtModules(root), "/ext-ui/frames/ui"); got.Code != 404 {
		t.Errorf("and not served: %d", got.Code)
	}
}

func TestExtFramesAreServedAsText(t *testing.T) {
	w := frameGet(newExtModules(frameRoot(t, `{"frames":[`+goodFrame+`]}`)), "/ext-ui/frames/ui")
	if w.Code != 200 || w.Body.String() != "<p>hi</p><script>window.x=1</script>" {
		t.Fatalf("status %d body %q", w.Code, w.Body.String())
	}
	h := w.Header()
	if !strings.HasPrefix(h.Get("Content-Type"), "text/plain") {
		t.Errorf("a frame's HTML must not be served as a page: %q", h.Get("Content-Type"))
	}
	if h.Get("X-Content-Type-Options") != "nosniff" || h.Get("Content-Security-Policy") != "sandbox" {
		t.Errorf("headers: %v", h)
	}
}

func TestExtFramesUnknownOrOddIDIs404(t *testing.T) {
	h := newExtModules(frameRoot(t, `{"frames":[`+goodFrame+`]}`))
	for _, u := range []string{"/ext-ui/frames/other", "/ext-ui/frames/UI", "/ext-ui/frames/..%2fui", "/ext-ui/frames/ui%2f..", "/ext-ui/frames/%2e%2e"} {
		if w := frameGet(h, u); w.Code == 200 {
			t.Errorf("%s answered 200", u)
		}
	}
}

func TestExtFramesDoNotNeedModulesToParse(t *testing.T) {
	// "modules" has a wrong type, so no module loads; the frames list is its own key and still works
	m := frameList(t, `{"modules":[{"id":"x","host_api":"one"}],"frames":[`+goodFrame+`]}`)
	if len(m.Frames) != 1 {
		t.Errorf("got %+v", m.Frames)
	}
}

func TestExtFramesSymlinkOutOfTheFolderIsRefused(t *testing.T) {
	root := frameRoot(t, `{"frames":[`+goodFrame+`]}`)
	link := filepath.Join(root, "extensions-ui", "ui", "index.html")
	if err := os.Remove(link); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(filepath.Join(root, "extensions-ui", "out.html"), link); err != nil {
		t.Skipf("no symlinks here: %v", err)
	}
	if w := frameGet(newExtModules(root), "/ext-ui/frames/ui"); w.Code == 200 {
		t.Errorf("a symlink out of the folder was served")
	}
}
