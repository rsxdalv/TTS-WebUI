package react_ui_backend

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/share"
)

// A share-link visitor arrives from this computer, through the qURL connector,
// and must still get none of its powers, in any mode.
func TestShareVisitorIsNeverThisComputer(t *testing.T) {
	ok := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(200) })
	docker := func(string) string { return "1" } // TTS_GO_PRIVILEGED_REMOTE
	for _, mode := range []PrivilegedMode{PrivilegedLocal, PrivilegedOpen, PrivilegedBlocked} {
		g := newGuards(mode, 7999, docker)
		for name, h := range map[string]http.Handler{"privileged": g.privileged(ok), "local only": g.localOnly(ok)} {
			r := httptest.NewRequest("POST", "http://127.0.0.1:7770/x", nil)
			r.RemoteAddr = "127.0.0.1:5555"
			r = r.WithContext(share.MarkVisitor(r.Context()))
			w := httptest.NewRecorder()
			h.ServeHTTP(w, r)
			if w.Code != http.StatusForbidden {
				t.Errorf("%s, %s: %d", mode, name, w.Code)
			}
		}
	}
}

// Through the gate and the front, with the public Host the connector forwards.
func TestShareVisitorThroughTheFront(t *testing.T) {
	front, err := NewHandler(Config{Root: exportFixture(t), Port: 7770, Routes: routes(t, "core-privileges,core-share,go-folders,go-hf-cache")})
	if err != nil {
		t.Fatal(err)
	}
	gate := share.Gate(front, "127.0.0.1:7771")
	for _, c := range []struct {
		method, path string
		want         int
		body         string
	}{
		{"GET", "/api/go-data/privileges", 200, `"allowed":false,"control_port":0,"visitor":true`},
		{"GET", "/api/go-data/share", 403, "share link"},
		{"POST", "/api/go-data/share/download", 403, "share link"},
		{"POST", "/api/go-data/share/start", 403, "share link"},
		{"POST", "/api/go-data/share/stop", 403, "share link"},
		{"GET", "/api/go-data/folders", 403, "share link"},
		{"POST", "/api/go-data/hf-cache/delete", 403, "share link"},
	} {
		r := httptest.NewRequest(c.method, "http://x"+c.path, strings.NewReader("{}"))
		r.Host, r.RemoteAddr = "abc.qurl.site", "127.0.0.1:5555"
		r.Header.Set("Content-Type", "application/json")
		if c.method != "GET" {
			r.Header.Set("Origin", "https://abc.qurl.site")
		}
		w := httptest.NewRecorder()
		gate.ServeHTTP(w, r)
		if w.Code != c.want || !strings.Contains(w.Body.String(), c.body) {
			t.Errorf("%s %s: %d %s", c.method, c.path, w.Code, w.Body.String())
		}
	}
}
