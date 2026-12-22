package react_ui_backend

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// The routes of package gradio are on the server, and reach the launcher through its Core.
func TestGradioRoutesAreMountedWithTheCore(t *testing.T) {
	var asked []string
	ctl := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		asked = append(asked, r.Method+" "+r.URL.Path+" "+r.Header.Get(coreTokenHeader))
		w.WriteHeader(http.StatusNotFound)
	}))
	t.Cleanup(ctl.Close)
	core := &Core{}
	core.Set(ctl.URL, "tok")
	for name, c := range map[string]*Core{"launcher": core, "no launcher": nil} {
		h, err := NewHandler(Config{Root: t.TempDir(), Port: testPort, Routes: routes(t, "gradio,gradio-file-proxy"), Core: c})
		if err != nil {
			t.Fatal(err)
		}
		call := func(method, path string) (int, string) {
			req := httptest.NewRequest(method, path, strings.NewReader("{}"))
			req.Host = "127.0.0.1:31050"
			w := httptest.NewRecorder()
			h.ServeHTTP(w, req)
			return w.Code, w.Body.String()
		}
		want := "is not installed as an engine"
		if c == nil {
			want = "the core API is not available"
		}
		if code, body := call("POST", "/api/gradio/mms"); code != http.StatusBadGateway || !strings.Contains(body, want) {
			t.Errorf("%s: %d %s", name, code, body)
		}
		if code, body := call("GET", "/api/gradio-file-proxy/engine/other.pkg/a.wav"); code != http.StatusBadRequest || body != `{"error":"Invalid path"}` {
			t.Errorf("%s: file proxy %d %s", name, code, body)
		}
	}
	if strings.Join(asked, ",") != "POST /api/engines/tts_webui_extension.mms/open tok" {
		t.Errorf("the launcher was asked %v", asked)
	}
}
