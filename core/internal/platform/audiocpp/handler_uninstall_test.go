package audiocpp

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
)

func uninstallCall(h *Handler, method, contentType, body string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, Prefix+"uninstall", strings.NewReader(body))
	r.RemoteAddr = "127.0.0.1:5000"
	r.Header.Set(TokenHeader, "tok")
	if contentType != "" {
		r.Header.Set("Content-Type", contentType)
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

// The uninstall route answers what it cannot do plainly: a model this version does not know, one that
// is not installed, a body that is not JSON, and a method that is not POST.
func TestTheUninstallRouteRefusesWhatItCannotRemove(t *testing.T) {
	root, _ := paths.New(t.TempDir())
	h := NewHandler(root, "tok", nil)
	for name, c := range map[string]struct {
		method, ct, body string
		code             int
	}{
		"unknown id":    {http.MethodPost, "application/json", `{"id":"no-such-model"}`, 404},
		"not installed": {http.MethodPost, "application/json", `{"id":"pocket-tts-en"}`, 404},
		"not JSON":      {http.MethodPost, "text/plain", `{"id":"pocket-tts-en"}`, 400},
		"extra fields":  {http.MethodPost, "application/json", `{"id":"pocket-tts-en","dir":"../x"}`, 400},
		"GET":           {http.MethodGet, "", "", 405},
	} {
		if w := uninstallCall(h, c.method, c.ct, c.body); w.Code != c.code {
			t.Errorf("%s: HTTP %d, want %d: %s", name, w.Code, c.code, w.Body)
		}
	}
}

// The runtime route says plainly when there is no runtime, and takes POST only.
func TestTheUninstallRuntimeRouteRefusesWhatItCannotRemove(t *testing.T) {
	root, _ := paths.New(t.TempDir())
	h := NewHandler(root, "tok", nil)
	call := func(method string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, Prefix+"uninstall-runtime", strings.NewReader("{}"))
		r.RemoteAddr = "127.0.0.1:5000"
		r.Header.Set(TokenHeader, "tok")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	if w := call(http.MethodPost); w.Code != 404 || !strings.Contains(w.Body.String(), "not installed") {
		t.Errorf("no runtime: HTTP %d %s", w.Code, w.Body)
	}
	if w := call(http.MethodGet); w.Code != 405 {
		t.Errorf("GET: HTTP %d", w.Code)
	}
}

// With no removed runtime the restore route says so before anything streams, and it takes POST only.
func TestTheRestoreRuntimeRouteRefusesWhenThereIsNothingToRestore(t *testing.T) {
	root, _ := paths.New(t.TempDir())
	h := NewHandler(root, "tok", nil)
	call := func(method string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, Prefix+"restore-runtime", strings.NewReader("{}"))
		r.RemoteAddr = "127.0.0.1:5000"
		r.Header.Set(TokenHeader, "tok")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	if w := call(http.MethodPost); w.Code != 404 || !strings.Contains(w.Body.String(), "no removed audio.cpp runtime") {
		t.Errorf("nothing removed: HTTP %d %s", w.Code, w.Body)
	}
	if w := call(http.MethodGet); w.Code != 405 {
		t.Errorf("GET: HTTP %d", w.Code)
	}
}
