package react_ui_backend

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/audiocpp"
)

// The chain with no platform installed: the browser routes reach the control API,
// the answers say what is missing, and nothing the browser sends can reach a
// route that is not claimed.
func TestAudioCppRoutesAnswerWithNothingInstalled(t *testing.T) {
	root := exportFixture(t)
	pr, _ := paths.New(root)
	ctl := httptest.NewServer(audiocpp.NewHandler(pr, fakeToken, nil))
	t.Cleanup(ctl.Close)
	core := &Core{}
	core.Set(ctl.URL, fakeToken)
	h, err := NewHandler(Config{Root: root, Port: testPort, Routes: routes(t, "core-audiocpp"), Core: core})
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)
	call := func(method, path, body string, hdr map[string]string, want int) string {
		t.Helper()
		var rd io.Reader
		if body != "" {
			rd = strings.NewReader(body)
		}
		r := request(t, method, srv.URL+path, rd, hdr)
		b, _ := io.ReadAll(r.Body)
		r.Body.Close()
		if r.StatusCode != want {
			t.Fatalf("%s %s: %d, want %d: %s", method, path, r.StatusCode, want, b)
		}
		return string(b)
	}
	st := call("GET", "/api/go-data/audiocpp/status", "", nil, 200)
	for _, want := range []string{`"ready":false`, `"id":"pocket-tts-en"`, `"installed":false`, `"rows"`, `"running":false`} {
		if !strings.Contains(st, want) {
			t.Errorf("status lacks %s: %s", want, st)
		}
	}
	if sp := call("POST", "/api/go-data/audiocpp/speech", `{"model":"pocket-tts-en","input":"hello"}`, jsonHdr, 502); !strings.Contains(sp, "not installed") {
		t.Errorf("speech: %s", sp)
	}
	if c := call("POST", "/api/go-data/audiocpp/cancel", `{}`, jsonHdr, 200); !strings.Contains(c, `"cancelled":false`) {
		t.Errorf("cancel: %s", c)
	}
	// Eject: stopping a server that is not running is fine.
	if s := call("POST", "/api/go-data/audiocpp/stop", `{}`, jsonHdr, 200); !strings.Contains(s, `"ok":true`) {
		t.Errorf("stop: %s", s)
	}
	// A form post cannot reach the generate or stop routes (CSRF rule of the front
	// door), and the platform cannot be installed from the browser.
	form := map[string]string{"Content-Type": "application/x-www-form-urlencoded"}
	call("POST", "/api/go-data/audiocpp/speech", `model=x`, form, 415)
	call("POST", "/api/go-data/audiocpp/stop", `x=1`, form, 415)
	r := request(t, http.MethodPost, srv.URL+"/api/go-data/audiocpp/install", strings.NewReader(`{}`), jsonHdr)
	r.Body.Close()
	if r.StatusCode == 200 {
		t.Error("install answered 200")
	}
}

// The eject button works on the normal port, for this computer; changing an
// extension's settings stays on the control port.
func TestEjectIsAllowedOnTheNormalPort(t *testing.T) {
	f := newFakeCore(t)
	core := &Core{}
	core.Set(f.srv.URL, fakeToken)
	h, err := NewHandler(Config{Root: exportFixture(t), Port: testPort, Routes: routes(t, "core-audiocpp,core-extension-manage"), Core: core, Privileged: PrivilegedBlocked, ControlPort: 7999})
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)
	for path, want := range map[string]int{
		"/api/go-data/audiocpp/stop":                         200,
		"/api/go-data/engines/tts_webui_extension.demo/stop": 200,
		"/api/go-data/extension-config/disable":              403,
	} {
		r := request(t, http.MethodPost, srv.URL+path, strings.NewReader(`{}`), jsonHdr)
		r.Body.Close()
		if r.StatusCode != want {
			t.Errorf("%s: %d, want %d", path, r.StatusCode, want)
		}
	}
}

// A model run may take longer than other control API calls are given.
func TestAudioCppRunsHaveNoTimeLimit(t *testing.T) {
	was := coreTimeout
	coreTimeout = 50 * time.Millisecond
	t.Cleanup(func() { coreTimeout = was })
	ctl := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		time.Sleep(300 * time.Millisecond)
		writeJSONStatus(w, http.StatusOK, map[string]bool{"ok": true})
	}))
	t.Cleanup(ctl.Close)
	core := &Core{}
	core.Set(ctl.URL, fakeToken)
	h := newAudioCpp(core)
	for path, want := range map[string]int{"speech": 200, "process": 200, "transcribe": 200, "cancel": 502} {
		r := httptest.NewRequest(http.MethodPost, "/api/go-data/audiocpp/"+path, strings.NewReader(`{}`))
		r.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != want {
			t.Errorf("%s: %d, want %d: %s", path, w.Code, want, w.Body)
		}
	}
}
