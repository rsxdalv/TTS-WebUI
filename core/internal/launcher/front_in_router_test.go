package launcher

import (
	"context"
	"fmt"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/supervise"
)

// startRouterCore runs the app in the normal layout: the router on the public port
// serves the React UI at "/".
func startRouterCore(t *testing.T) (*supervise.Supervisor, string) {
	t.Helper()
	root, publicPort, reactPort := coreInstall(t)
	cfg := superviseConfig(root, options{noBrowser: true})
	cfg.ReactPort = reactPort // unused in this layout; a free port keeps the config valid
	sup, err := supervise.New(cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(sup.Stop)
	if err := sup.Start(context.Background()); err != nil {
		t.Fatalf("Start: %v", err)
	}
	return sup, fmt.Sprintf("http://127.0.0.1:%d", publicPort)
}

func TestRouterServesTheFrontAtRoot(t *testing.T) {
	sup, pub := startRouterCore(t)

	// The React UI and its API are the public port's "/".
	if code, body := httpGet(t, pub+"/"); code != 200 || !strings.Contains(body, "TTS WebUI") {
		t.Fatalf("public /: %d %q", code, body)
	}
	if code, body := httpGet(t, pub+"/api/go-data/logs/files"); code != 200 || strings.TrimSpace(body) != "[]" {
		t.Errorf("the front's API on the public port: %d %q", code, body)
	}
	// The status of the React part reports the public port: no port of its own.
	for _, st := range sup.Statuses() {
		if st.Name == supervise.NameReact {
			if !strings.HasSuffix(pub, fmt.Sprintf(":%d", st.Port)) {
				t.Errorf("react-ui reports port %d, want the public port (%s)", st.Port, pub)
			}
		}
	}
}

// While the front is not mounted, "/" says so.
func TestFrontStoppedPage(t *testing.T) {
	w := httptest.NewRecorder()
	frontStoppedPage().ServeHTTP(w, httptest.NewRequest("GET", "/", nil))
	if w.Code != 503 || !strings.Contains(w.Body.String(), "frontend is not running") {
		t.Fatalf("%d %q", w.Code, w.Body.String())
	}
}
