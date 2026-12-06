package react_ui_backend

import (
	"encoding/json"
	"net/http"
	"testing"
)

func extPageHandler(t *testing.T, mode PrivilegedMode, allowOnControl bool) http.Handler {
	t.Helper()
	h, err := NewHandler(Config{Root: exportFixture(t), Port: testPort, Routes: routes(t, "ext-page"),
		Privileged: mode, ControlPort: 7999, AllowNormalOnlyOnControl: allowOnControl})
	if err != nil {
		t.Fatal(err)
	}
	return h
}

// Extension pages are served on the normal port and refused on the control port, like the add-on modules.
func TestExtPageIsNotServedOnTheControlPortByDefault(t *testing.T) {
	for _, path := range []string{"/ext-page/manifest.json", "/ext-page/files/hello/page.json"} {
		rec := getExtUI(extPageHandler(t, PrivilegedOpen, false), path)
		if rec.Code != http.StatusForbidden {
			t.Fatalf("%s on the control port: %d, want 403", path, rec.Code)
		}
		var body struct {
			Blocked bool `json:"blocked"`
		}
		_ = json.Unmarshal(rec.Body.Bytes(), &body)
		if !body.Blocked {
			t.Errorf("%s: the refusal is not the blocked shape: %s", path, rec.Body)
		}
	}
}

func TestExtPageServedWhereAllowed(t *testing.T) {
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
		rec := getExtUI(extPageHandler(t, c.mode, c.allow), "/ext-page/manifest.json")
		if rec.Code != http.StatusOK {
			t.Errorf("%s: %d, want 200 (the empty list): %s", c.name, rec.Code, rec.Body)
		}
	}
}
