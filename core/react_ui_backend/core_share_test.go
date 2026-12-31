package react_ui_backend

import (
	"net"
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

// The server settings say how the owner's machine is set up: login names,
// certificate paths, host names. A visitor gets none of it; this computer and
// the network still do.
func TestShareVisitorCannotReadServerSettings(t *testing.T) {
	f := newFakeCore(t)
	f.config = `{"gradio_interface_options":{"server_name":"owner-pc","auth":"owner-login:pw","ssl_keyfile":"/home/owner/key.pem",` +
		`"ssl_certfile":"/home/owner/cert.pem"},"proxy":{"allowed_hosts":["my-nas.local"]}}`
	core := &Core{}
	core.Set(f.srv.URL, fakeToken)
	secrets := []string{"owner-pc", "owner-login", "/home/owner/key.pem", "/home/owner/cert.pem", "my-nas.local"}
	for _, mode := range []PrivilegedMode{PrivilegedLocal, PrivilegedOpen, PrivilegedBlocked} {
		front, err := NewHandler(Config{Root: exportFixture(t), Port: 7770, Routes: routes(t, "core-settings"), Core: core,
			Privileged: mode, ControlPort: 7999, LAN: true})
		if err != nil {
			t.Fatal(err)
		}
		front.(*handler).lan.lookup = func() ([]net.IP, error) { return []net.IP{net.ParseIP("192.168.1.5")}, nil }
		gate := share.Gate(front, "127.0.0.1:7771")
		for _, method := range []string{"GET", "HEAD"} {
			r := httptest.NewRequest(method, "http://x/api/go-data/server-settings", nil)
			r.Host, r.RemoteAddr = "abc.qurl.site", "127.0.0.1:5555"
			w := httptest.NewRecorder()
			gate.ServeHTTP(w, r)
			if w.Code != http.StatusForbidden || !strings.Contains(w.Body.String(), "share link") {
				t.Errorf("%s, visitor %s: %d %s", mode, method, w.Code, w.Body.String())
			}
			for _, s := range secrets {
				if strings.Contains(w.Body.String(), s) {
					t.Errorf("%s, visitor %s: the answer holds %q", mode, method, s)
				}
			}
		}
		for name, peer := range map[string]string{"127.0.0.1:7770": "127.0.0.1:5555", "192.168.1.5:7770": "192.168.1.9:5555"} {
			r := httptest.NewRequest("GET", "http://x/api/go-data/server-settings", nil)
			r.Host, r.RemoteAddr = name, peer
			w := httptest.NewRecorder()
			front.ServeHTTP(w, r)
			if w.Code != http.StatusOK {
				t.Errorf("%s, %s: %d %s", mode, peer, w.Code, w.Body.String())
				continue
			}
			for _, s := range secrets {
				if !strings.Contains(w.Body.String(), s) {
					t.Errorf("%s, %s: %q is missing from %s", mode, peer, s, w.Body.String())
				}
			}
		}
	}
}
