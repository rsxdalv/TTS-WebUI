package react_ui_backend

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strconv"
	"testing"
)

func extUIHandler(t *testing.T, mode PrivilegedMode, allowOnControl bool) http.Handler {
	t.Helper()
	h, err := NewHandler(Config{Root: exportFixture(t), Port: testPort, Routes: routes(t, "ext-ui"),
		Privileged: mode, ControlPort: 7999, AllowNormalOnlyOnControl: allowOnControl})
	if err != nil {
		t.Fatal(err)
	}
	return h
}

func getExtUI(h http.Handler, path string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodGet, path, nil)
	req.Host = "127.0.0.1:" + strconv.Itoa(testPort)
	req.RemoteAddr = "127.0.0.1:50000"
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

// Add-on modules are served on the normal port and refused on the control port,
// unless the setting that blocks them there is off.
func TestExtUIIsNotServedOnTheControlPortByDefault(t *testing.T) {
	for _, path := range []string{"/ext-ui/manifest.json", "/ext-ui/files/hello/index.js", "/ext-ui/frames/ui"} {
		rec := getExtUI(extUIHandler(t, PrivilegedOpen, false), path)
		if rec.Code != http.StatusForbidden {
			t.Fatalf("%s on the control port: %d, want 403", path, rec.Code)
		}
		var body struct {
			Blocked     bool `json:"blocked"`
			ControlPort int  `json:"control_port"`
		}
		_ = json.Unmarshal(rec.Body.Bytes(), &body)
		if !body.Blocked || body.ControlPort != 7999 {
			t.Errorf("%s: the refusal is not the blocked shape: %s", path, rec.Body)
		}
	}
}

func TestExtUIServedWhereAllowed(t *testing.T) {
	cases := []struct {
		name  string
		mode  PrivilegedMode
		allow bool
	}{
		{"the normal port", PrivilegedBlocked, false},
		{"a server without a control port", PrivilegedLocal, false},
		{"the control port with the block off", PrivilegedOpen, true},
	}
	for _, c := range cases {
		rec := getExtUI(extUIHandler(t, c.mode, c.allow), "/ext-ui/manifest.json")
		if rec.Code != http.StatusOK {
			t.Errorf("%s: %d, want 200 (the empty list): %s", c.name, rec.Code, rec.Body)
		}
	}
}
