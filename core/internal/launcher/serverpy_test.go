package launcher

import (
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/system"
	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/appenv"
)

func get(t *testing.T, url, token string) (int, string) {
	t.Helper()
	req, err := http.NewRequest(http.MethodGet, url, nil)
	if err != nil {
		t.Fatal(err)
	}
	if token != "" {
		req.Header.Set("X-TTS-Core-Token", token)
	}
	resp, err := (&http.Client{Timeout: 5 * time.Second}).Do(req)
	if err != nil {
		t.Fatalf("GET %s: %v", url, err)
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(resp.Body)
	return resp.StatusCode, string(b)
}

func TestServerPyServesTheControlAPIAndTheHomePage(t *testing.T) {
	sp, err := startServerPyOn(makeRoot(t), "127.0.0.1", 0, testPlat(t), appenv.Flags{NoReact: true})
	if err != nil {
		t.Fatal(err)
	}
	defer sp.Close()
	settle(t)

	if !strings.HasPrefix(sp.coreURL, "http://127.0.0.1:") {
		t.Errorf("coreURL = %q, want a loopback URL", sp.coreURL)
	}
	if len(sp.coreToken) != 64 {
		t.Errorf("token has %d hex chars, want 64", len(sp.coreToken))
	}
	// Without the token the control API refuses; with it, it answers.
	if code, _ := get(t, sp.coreURL+"/api/routes", ""); code != 403 {
		t.Errorf("GET /api/routes without the token = %d, want 403", code)
	}
	if code, _ := get(t, sp.coreURL+"/api/routes", sp.coreToken); code != 200 {
		t.Errorf("GET /api/routes = %d, want 200", code)
	}
	// Nothing answers for Gradio any more: "/" of the public port is the home page.
	if code, body := get(t, "http://"+sp.publicAddr+"/", ""); code != 200 || !strings.Contains(body, "Open the TTS WebUI") {
		t.Errorf("public / = %d %q", code, body)
	}

	sp.Close()
	sp.Close() // idempotent
	if c, err := net.DialTimeout("tcp", sp.publicAddr, time.Second); err == nil {
		c.Close()
		t.Errorf("router still listening on %s after Close", sp.publicAddr)
	}
	if c, err := net.DialTimeout("tcp", strings.TrimPrefix(sp.coreURL, "http://"), time.Second); err == nil {
		c.Close()
		t.Errorf("control API still listening after Close")
	}
}

// With the front in the router, "/" says the front is not running until it is mounted.
func TestServerPyHomeWhileTheFrontIsNotMounted(t *testing.T) {
	sp, err := startServerPyOn(makeRoot(t), "127.0.0.1", 0, testPlat(t), appenv.Flags{NoReact: true}, withFrontInRouter())
	if err != nil {
		t.Fatal(err)
	}
	defer sp.Close()
	settle(t)
	if code, body := get(t, "http://"+sp.publicAddr+"/", ""); code != 503 || !strings.Contains(body, "frontend is not running") {
		t.Errorf("public / = %d %q", code, body)
	}
}

func TestServerPyPublicPortInUse(t *testing.T) {
	busy, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer busy.Close()
	port := busy.Addr().(*net.TCPAddr).Port
	_, err = startServerPyOn(makeRoot(t), "127.0.0.1", port, testPlat(t), appenv.Flags{NoReact: true})
	if err == nil || !strings.Contains(err.Error(), "in use") {
		t.Fatalf("got %v, want a port-in-use error", err)
	}
}

func freePort() (int, error) {
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return 0, err
	}
	defer l.Close()
	return l.Addr().(*net.TCPAddr).Port, nil
}

func TestServerPyUsesConfigPort(t *testing.T) {
	root := makeRoot(t)
	port, err := freePort()
	if err != nil {
		t.Fatal(err)
	}
	cfg := `{"gradio_interface_options": {"auth": null, "server_name": "127.0.0.1", "server_port": ` + strconv.Itoa(port) + `}}`
	if err := os.WriteFile(filepath.Join(root.Dir(), "config.json"), []byte(cfg), 0o644); err != nil {
		t.Fatal(err)
	}
	sp, err := startServerPy(root, systemPlat(root), appenv.Flags{NoReact: true})
	if err != nil {
		t.Fatal(err)
	}
	defer sp.Close()
	settle(t)
	if want := "127.0.0.1:" + strconv.Itoa(port); sp.publicAddr != want {
		t.Fatalf("router on %s, want %s (config.json server_port)", sp.publicAddr, want)
	}
}

func TestServerPyPrepsFoldersAndEnv(t *testing.T) {
	root := makeRoot(t)
	port, err := freePort()
	if err != nil {
		t.Fatal(err)
	}
	cfg := `{"gradio_interface_options": {"auth": null, "server_name": "127.0.0.1", "server_port": ` + strconv.Itoa(port) + `}}`
	if err := os.WriteFile(filepath.Join(root.Dir(), "config.json"), []byte(cfg), 0o644); err != nil {
		t.Fatal(err)
	}
	sp, err := startServerPy(root, systemPlat(root), appenv.Flags{NoReact: true})
	if err != nil {
		t.Fatal(err)
	}
	defer sp.Close()
	settle(t)
	for _, d := range []string{"outputs", "favorites"} {
		if st, err := os.Stat(filepath.Join(root.Dir(), d)); err != nil || !st.IsDir() {
			t.Errorf("%s was not created: %v", d, err)
		}
	}
	if _, err := os.Stat(filepath.Join(root.Dir(), ".env")); err != nil {
		t.Errorf(".env was not generated: %v", err)
	}
}

// docker binds the public port to every interface; the launcher always runs React itself.
func TestOptionsFlags(t *testing.T) {
	o := buildOptions([]Option{WithNoBrowser(), WithDocker()})
	if want := (appenv.Flags{NoReact: true, Docker: true}); o.flags() != want {
		t.Errorf("flags = %+v, want %+v", o.flags(), want)
	}
	if o := buildOptions(nil); o.flags() != (appenv.Flags{NoReact: true}) {
		t.Errorf("default flags = %+v, want only NoReact", o.flags())
	}
}

// settle lets the engine autostart goroutine, which Close cancels but does not wait
// for, end before the test's temp folder is removed (it writes into the folder).
func settle(t *testing.T) {
	t.Helper()
	t.Cleanup(func() { time.Sleep(300 * time.Millisecond) })
}

// testPlat is the system platform on a temp root.
func testPlat(t *testing.T) platform.Platform {
	t.Helper()
	return systemPlat(makeRoot(t))
}

// systemPlat is the system platform with env added to every command.
func systemPlat(root paths.Root, env ...string) platform.Platform {
	return system.New(system.Options{Root: root, Env: env})
}
