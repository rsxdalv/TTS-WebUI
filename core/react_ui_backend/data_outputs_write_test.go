package react_ui_backend

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// A control API that answers like the history service: a collection that
// exists and a generation already saved are 409, a good call is 200.
func fakeHistoryCore(t *testing.T, seen *[]string) *Core {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		*seen = append(*seen, r.Method+" "+r.URL.Path+" "+string(b))
		w.Header().Set("Content-Type", "application/json")
		switch {
		case r.URL.Path == "/api/history/create-collection" && strings.Contains(string(b), `"dup"`):
			w.WriteHeader(http.StatusConflict)
			_, _ = io.WriteString(w, `{"error":"already exists: collection \"dup\""}`)
		case r.URL.Path == "/api/history/create-collection":
			_, _ = io.WriteString(w, `{"collections":["outputs","favorites","collections/new"],"ui":{"__gradio__":"Button"}}`)
		case r.URL.Path == "/api/history/copy" && strings.Contains(string(b), "again"):
			w.WriteHeader(http.StatusConflict)
			_, _ = io.WriteString(w, `{"error":"already exists"}`)
		case r.URL.Path == "/api/history/copy":
			_, _ = io.WriteString(w, `{"__gradio__":"Dropdown","props":{"value":"Saved"}}`)
		case r.URL.Path == "/api/history/delete" && strings.Contains(string(b), "gone"):
			w.WriteHeader(http.StatusNotFound)
			_, _ = io.WriteString(w, `{"error":"not found: outputs/gone"}`)
		case r.URL.Path == "/api/history/delete":
			_, _ = io.WriteString(w, `{"ok":true}`)
		case r.URL.Path == "/api/history/open-folder" && strings.Contains(string(b), "a.wav"):
			w.WriteHeader(http.StatusBadRequest)
			_, _ = io.WriteString(w, `{"error":"invalid: not a folder"}`)
		case r.URL.Path == "/api/history/open-folder", r.URL.Path == "/api/history/save-to-voices":
			_, _ = io.WriteString(w, `{"ok":true}`)
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	t.Cleanup(srv.Close)
	core := &Core{}
	core.Set(srv.URL, "t")
	return core
}

func TestOutputsWrite(t *testing.T) {
	var seen []string
	h := newOutputsWrite(fakeHistoryCore(t, &seen))
	call := func(path, ct, body string) (int, string) {
		r := httptest.NewRequest("POST", "http://127.0.0.1:7770"+path, strings.NewReader(body))
		if ct != "" {
			r.Header.Set("Content-Type", ct)
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w.Code, w.Body.String()
	}
	const js = "application/json"
	const col, save, del = "/api/go-data/outputs-collections", "/api/go-data/outputs-save", "/api/go-data/outputs-delete"

	if code, body := call(col, js, `{"name":"new"}`); code != 200 || strings.TrimSpace(body) != `{"collections":["outputs","favorites","collections/new"]}` {
		t.Errorf("create: %d %s (only the list is passed on, not the Gradio marker)", code, body)
	}
	if code, body := call(save, js, `{"directory":"outputs\\a","to":"collections/new"}`); code != 200 || strings.TrimSpace(body) != `{"ok":true}` {
		t.Errorf("save: %d %s", code, body)
	}
	// What the service says about a collection or a copy that exists is passed on.
	if code, body := call(col, js, `{"name":"dup"}`); code != 409 || !strings.Contains(body, "already exists") {
		t.Errorf("duplicate collection: %d %s", code, body)
	}
	if code, _ := call(save, js, `{"directory":"outputs/again","to":"favorites"}`); code != 409 {
		t.Errorf("saved twice: %d", code)
	}
	if code, body := call(del, js, `{"directory":"outputs\\a"}`); code != 200 || strings.TrimSpace(body) != `{"ok":true}` {
		t.Errorf("delete: %d %s", code, body)
	}
	if code, _ := call(del, js, `{"directory":"outputs/gone"}`); code != 404 {
		t.Errorf("delete of something that is not there: %d", code)
	}
	const open, voice = "/api/go-data/outputs-open", "/api/go-data/outputs-save-voice"
	if code, body := call(open, js, `{"directory":"outputs\\a"}`); code != 200 || strings.TrimSpace(body) != `{"ok":true}` {
		t.Errorf("open: %d %s", code, body)
	}
	if code, body := call(open, js, `{"directory":"outputs/a/a.wav"}`); code != 400 || !strings.Contains(body, "not a folder") {
		t.Errorf("open a file: %d %s (the service's answer is passed on)", code, body)
	}
	if code, body := call(voice, js, `{"npz":"outputs/a/a.npz"}`); code != 200 || strings.TrimSpace(body) != `{"ok":true}` {
		t.Errorf("save to voices: %d %s", code, body)
	}
	// Refused before the service is asked.
	n := len(seen)
	for name, c := range map[string]struct {
		path, ct, body string
		want           int
	}{
		"form post":      {col, "application/x-www-form-urlencoded", "name=x", 415},
		"no name":        {col, js, `{}`, 400},
		"empty name":     {col, js, `{"name":""}`, 400},
		"extra field":    {col, js, `{"name":"x","path":"../.."}`, 400},
		"save no dir":    {save, js, `{"to":"favorites"}`, 400},
		"save no target": {save, js, `{"directory":"outputs/a"}`, 400},
		"save extra":     {save, js, `{"directory":"outputs/a","to":"favorites","overwrite":true}`, 400},
		"not json":       {save, js, `nope`, 400},
		"delete no dir":  {del, js, `{}`, 400},
		"delete extra":   {del, js, `{"directory":"outputs/a","recursive":true}`, 400},
		"delete form":    {del, "text/plain", `directory=outputs/a`, 415},
		"open no dir":    {open, js, `{}`, 400},
		"open extra":     {open, js, `{"directory":"outputs/a","program":"calc"}`, 400},
		"voice no npz":   {voice, js, `{}`, 400},
		"voice extra":    {voice, js, `{"npz":"outputs/a/a.npz","to":"x"}`, 400},
		"voice form":     {voice, "text/plain", `npz=a`, 415},
		"other path":     {"/api/go-data/outputs-other", js, `{}`, 404},
	} {
		if code, _ := call(c.path, c.ct, c.body); code != c.want {
			t.Errorf("%s: %d, want %d", name, code, c.want)
		}
	}
	if len(seen) != n {
		t.Errorf("a refused request reached the service: %v", seen[n:])
	}
	// Only the fields of the contract are forwarded.
	if want := `POST /api/history/copy {"directory":"outputs\\a","to":"collections/new"}`; seen[1] != want {
		t.Errorf("forwarded %q, want %q", seen[1], want)
	}
	// No control API: 503, not a hang or a crash.
	h = newOutputsWrite(&Core{})
	if code, _ := call(col, js, `{"name":"x"}`); code != 503 {
		t.Errorf("no core API: %d", code)
	}
}

// Open folder opens a window on the machine the app runs on, so a page opened
// over the network does not get it.
func TestOutputsOpenOnlyOnThisComputer(t *testing.T) {
	var seen []string
	h := newOutputsWrite(fakeHistoryCore(t, &seen))
	for host, want := range map[string]int{"127.0.0.1:7770": 200, "localhost:7770": 200, "[::1]:7770": 200, "192.168.1.5:7770": 403, "myhost.lan:7770": 403} {
		r := httptest.NewRequest("POST", "http://"+host+"/api/go-data/outputs-open", strings.NewReader(`{"directory":"outputs/a"}`))
		r.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != want {
			t.Errorf("%s: %d, want %d", host, w.Code, want)
		}
	}
	if len(seen) != 3 {
		t.Errorf("%d requests reached the service, want 3: %v", len(seen), seen)
	}
}
