package launcher

// These tests run the launcher's own supervisor wiring (superviseConfig: react
// prep, the Go side with its real control API and services, the React front) on
// a temp install that has no Python environment.

import (
	"context"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/supervise"
)

func freeLoopbackPort(t *testing.T) int {
	t.Helper()
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer l.Close()
	return l.Addr().(*net.TCPAddr).Port
}

// coreInstall is a temp install with a static export, a config.json on free
// ports and nothing else: no installer_files, no Python.
func coreInstall(t *testing.T) (root paths.Root, publicPort, reactPort int) {
	t.Helper()
	dir := t.TempDir()
	root, err := paths.New(dir)
	if err != nil {
		t.Fatal(err)
	}
	out := filepath.Join(dir, "frontend", "out")
	if err := os.MkdirAll(out, 0o755); err != nil {
		t.Fatal(err)
	}
	for name, body := range map[string]string{"_tts-export.json": `{}`, "index.html": "<html><body>TTS WebUI</body></html>"} {
		if err := os.WriteFile(filepath.Join(out, name), []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	publicPort, reactPort = freeLoopbackPort(t), freeLoopbackPort(t)
	cfg := fmt.Sprintf(`{"gradio_interface_options":{"server_port":%d,"server_name":"127.0.0.1","auth":null,"inbrowser":false}}`, publicPort)
	if err := os.WriteFile(filepath.Join(dir, "config.json"), []byte(cfg), 0o644); err != nil {
		t.Fatal(err)
	}
	return root, publicPort, reactPort
}

func httpGet(t *testing.T, url string) (int, string) {
	t.Helper()
	client := &http.Client{Timeout: 10 * time.Second}
	resp, err := client.Get(url)
	if err != nil {
		t.Fatalf("GET %s: %v", url, err)
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(resp.Body)
	return resp.StatusCode, string(b)
}

// startCore runs the app in the two-port layout (the React UI on its own port,
// a page that points at it at "/" of the public port), which TTS_FRONT_IN_ROUTER=0
// keeps; startRouterCore is the new one.
func startCore(t *testing.T, root paths.Root, reactPort int, mutate func(*supervise.Config)) *supervise.Supervisor {
	t.Helper()
	t.Setenv("TTS_FRONT_IN_ROUTER", "0")
	cfg := superviseConfig(root, options{noBrowser: true})
	cfg.ReactPort = reactPort
	if mutate != nil {
		mutate(&cfg)
	}
	sup, err := supervise.New(cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(sup.Stop)
	return sup
}

func TestCoreBootsWithNoPythonEnvironment(t *testing.T) {
	root, publicPort, reactPort := coreInstall(t)
	sup := startCore(t, root, reactPort, nil) // no .gpu either
	if err := sup.Start(context.Background()); err != nil {
		t.Fatalf("Start with no Python env must succeed: %v", err)
	}
	base := fmt.Sprintf("http://127.0.0.1:%d", reactPort)
	if code, body := httpGet(t, base+"/"); code != 200 || !strings.Contains(body, "TTS WebUI") {
		t.Fatalf("front: %d %q", code, body)
	}
	// The public port has no front on it in this layout: "/" points at the React
	// port (it is not a 502) and the extension pages are still served there.
	pub := fmt.Sprintf("http://127.0.0.1:%d", publicPort)
	if code, body := httpGet(t, pub+"/"); code != 200 || !strings.Contains(body, "Open the TTS WebUI") {
		t.Fatalf("public /: %d %q", code, body)
	}
	if code, _ := httpGet(t, pub+"/healthz"); code != 200 {
		t.Fatalf("public /healthz: %d", code)
	}
	// Routes backed by the real control API and services, with no Python.
	if code, body := httpGet(t, base+"/api/go-data/logs/files"); code != 200 || strings.TrimSpace(body) != "[]" {
		t.Errorf("logs: %d %q", code, body)
	}
	if code, body := httpGet(t, base+"/api/go-data/model-locations"); code != 200 || !strings.Contains(body, "hf_home") {
		t.Errorf("model locations: %d %q", code, body)
	}
	if code, body := httpGet(t, base+"/api/go-data/pip-list"); code != 409 || !strings.Contains(body, "no Python environment") {
		t.Errorf("pip list: %d %q", code, body)
	}
	if code, body := httpGet(t, base+"/api/go-data/server-settings"); code != 200 || !strings.Contains(body, "server_port") {
		t.Errorf("settings: %d %q", code, body)
	}
	sup.Stop()
	if c, err := net.DialTimeout("tcp", fmt.Sprintf("127.0.0.1:%d", reactPort), 200*time.Millisecond); err == nil {
		_ = c.Close()
		t.Error("the front must be closed after Stop")
	}
}
