package launcher

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
)

// lanStatusFor asks a launcher for an install with that config.json ("": none).
func lanStatusFor(t *testing.T, config string, opts ...Option) lanStatus {
	t.Helper()
	dir := t.TempDir()
	if config != "" {
		if err := os.WriteFile(filepath.Join(dir, "config.json"), []byte(config), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	root, err := paths.New(dir)
	if err != nil {
		t.Fatal(err)
	}
	rec := httptest.NewRecorder()
	New(root, opts...).handleAppLAN().ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/app/lan", nil))
	var st lanStatus
	if err := json.NewDecoder(rec.Body).Decode(&st); err != nil {
		t.Fatal(err)
	}
	return st
}

// The launcher UI gets the LAN warning only in LAN mode, with the same text the
// launcher logs (R2-8).
func TestAppLANStatus(t *testing.T) {
	t.Setenv("TTS_GO_PROXY", "")
	t.Setenv("TTS_GO_PROXY_LISTEN", "")
	if st := lanStatusFor(t, ""); st.LAN || st.Warning != "" {
		t.Fatalf("default: %+v, want no LAN", st)
	}
	t.Setenv("TTS_GO_PROXY_LISTEN", "lan")
	st := lanStatusFor(t, "")
	if !st.LAN || !strings.Contains(st.Warning, "no password") || !strings.Contains(st.Warning, "reachable from the network") {
		t.Fatalf("lan: %+v", st)
	}
	t.Setenv("TTS_GO_PROXY_LISTEN", "lna")
	if st := lanStatusFor(t, ""); st.LAN {
		t.Fatalf("invalid value: %+v, want no LAN", st)
	}
}

// The addresses name the port the React UI is served on: the router's public
// port, or the front's own port in the two-port layout.
func TestAppLANPort(t *testing.T) {
	config := func(extra string) string {
		return `{"gradio_interface_options":{"server_port":8123,"server_name":"127.0.0.1","auth":null` + extra + `}}`
	}
	for _, c := range []struct {
		name, config, frontInRouter, reactPort string
		opts                                   []Option
		scheme                                 string
		port                                   int
	}{
		{name: "no config.json", scheme: "http", port: 7770},
		{name: "server_port", config: config(""), scheme: "http", port: 8123},
		{name: "docker", config: config(""), opts: []Option{WithDocker()}, scheme: "http", port: 7770},
		{name: "unreadable config", config: "{", scheme: "http", port: 7770},
		{name: "TLS", config: config(`,"ssl_certfile":"c.pem","ssl_keyfile":"k.pem"`), scheme: "https", port: 8123},
		{name: "two ports", config: config(""), frontInRouter: "0", scheme: "http", port: 3000},
		{name: "two ports, REACT_UI_PORT", config: config(""), frontInRouter: "0", reactPort: "3111", scheme: "http", port: 3111},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Setenv("TTS_GO_PROXY", "")
			t.Setenv("TTS_GO_PROXY_LISTEN", "lan")
			t.Setenv("TTS_FRONT_IN_ROUTER", c.frontInRouter)
			t.Setenv("REACT_UI_PORT", c.reactPort)
			st := lanStatusFor(t, c.config, c.opts...)
			port := strconv.Itoa(c.port)
			// A machine with no network address gets the port in words.
			want := "port " + port
			if len(st.URLs) > 0 {
				want = st.URLs[0]
			}
			if !st.LAN || !strings.Contains(st.Warning, want) {
				t.Fatalf("%+v, want LAN and %q in the warning", st, want)
			}
			for _, u := range st.URLs {
				if !strings.HasPrefix(u, c.scheme+"://") || !strings.HasSuffix(u, ":"+port) {
					t.Errorf("URL %q, want %s on port %s", u, c.scheme, port)
				}
			}
		})
	}
}

// Without a React UI there is nothing to reach from the network.
func TestAppLANWithoutReact(t *testing.T) {
	t.Setenv("TTS_GO_PROXY", "")
	t.Setenv("TTS_GO_PROXY_LISTEN", "lan")
	if st := lanStatusFor(t, "", WithNoReact()); st.LAN || st.Warning != "" {
		t.Fatalf("%+v, want no LAN", st)
	}
}
