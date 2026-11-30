package launcher

import (
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/server"
)

func unusedPort(t *testing.T) int {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer ln.Close()
	return ln.Addr().(*net.TCPAddr).Port
}

// The launcher's one listener: the launcher's API behind its token, the React UI
// with the privileged routes open, one origin.
func TestControlPortServesTheLauncherAndTheUI(t *testing.T) {
	l, _ := storageLauncher(t)
	port := unusedPort(t)
	srv, err := server.New(port)
	if err != nil {
		t.Fatal(err)
	}
	l.Register(srv)
	ctl, err := l.StartControl(srv, port)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(ctl.Close)
	base := fmt.Sprintf("http://127.0.0.1:%d", port)

	get := func(path string, hdr map[string]string) (*http.Response, string) {
		t.Helper()
		req, _ := http.NewRequest("GET", base+path, nil)
		for k, v := range hdr {
			if k == "Host" {
				req.Host = v
				continue
			}
			req.Header.Set(k, v)
		}
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		b, _ := io.ReadAll(resp.Body)
		return resp, string(b)
	}

	if r, _ := get("/api/health", nil); r.StatusCode != 200 {
		t.Fatalf("health: %d", r.StatusCode)
	}
	// The launcher's API needs its token.
	if r, _ := get("/api/steps/status", nil); r.StatusCode != http.StatusForbidden {
		t.Fatalf("steps without a token: %d", r.StatusCode)
	}
	// Every page the browser loads carries it as a cookie; a script or an API call does not get one.
	page, _ := get("/", map[string]string{"Accept": "text/html"})
	var cookie *http.Cookie
	for _, c := range page.Cookies() {
		if strings.HasPrefix(c.Name, "tts-token-") {
			cookie = c
		}
	}
	if cookie == nil || !cookie.HttpOnly || cookie.SameSite != http.SameSiteStrictMode {
		t.Fatalf("the page did not set the token cookie: %v", page.Header["Set-Cookie"])
	}
	if r, _ := get("/api/go-data/privileges", nil); len(r.Cookies()) != 0 {
		t.Fatal("an API call got the token cookie")
	}
	r, _ := get("/api/steps/status", map[string]string{"Cookie": cookie.Name + "=" + cookie.Value})
	if r.StatusCode != 200 {
		t.Fatalf("steps with the cookie: %d", r.StatusCode)
	}
	// The UI side is the control port: privileged routes open.
	_, body := get("/api/go-data/privileges", nil)
	var priv struct {
		Mode        string `json:"mode"`
		ControlPort int    `json:"control_port"`
	}
	if err := json.Unmarshal([]byte(body), &priv); err != nil || priv.Mode != "open" || priv.ControlPort != port {
		t.Fatalf("privileges: %s", body)
	}
	// A page addressed to another name is refused (DNS rebinding), on both sides.
	for _, path := range []string{"/", "/api/steps/status"} {
		if r, _ := get(path, map[string]string{"Host": "evil.test:" + fmt.Sprint(port)}); r.StatusCode != http.StatusBadRequest {
			t.Errorf("%s with a foreign Host: %d", path, r.StatusCode)
		}
	}
}

// A folder with only the launcher has no UI yet: a page request gets the download
// page (with the token cookie, so its buttons work); once the export is there, the UI.
func TestControlPortOffersTheDownloadBeforeAnyUIExists(t *testing.T) {
	l, dir := storageLauncher(t)
	port := unusedPort(t)
	srv, err := server.New(port)
	if err != nil {
		t.Fatal(err)
	}
	l.Register(srv)
	ctl, err := l.StartControl(srv, port)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(ctl.Close)
	page := func() (*http.Response, string) {
		req, _ := http.NewRequest("GET", fmt.Sprintf("http://127.0.0.1:%d/launcher", port), nil)
		req.Header.Set("Accept", "text/html")
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		b, _ := io.ReadAll(resp.Body)
		return resp, string(b)
	}
	resp, body := page()
	if resp.StatusCode != 200 || !strings.Contains(body, "/api/steps/download") || len(resp.Cookies()) == 0 {
		t.Fatalf("no download page: %d %q", resp.StatusCode, body)
	}
	writeFile(t, dir+"/frontend/out/_tts-export.json", "{}")
	writeFile(t, dir+"/frontend/out/index.html", "<!doctype html><title>the app</title>")
	if _, body := page(); strings.Contains(body, "/api/steps/download") {
		t.Fatalf("the download page is still served with a UI present: %q", body)
	}
}

// The page is plain script in a Go string: a stray newline in a JS string literal
// would break it silently, so the script must parse.
func TestBootstrapPageScriptHasNoBrokenStringLiterals(t *testing.T) {
	script := bootstrapPage[strings.Index(bootstrapPage, "<script>")+8 : strings.Index(bootstrapPage, "</script>")]
	for i, line := range strings.Split(script, "\n") {
		if strings.Count(line, `"`)%2 != 0 {
			t.Errorf("script line %d has an unbalanced quote: %q", i+1, line)
		}
	}
}
