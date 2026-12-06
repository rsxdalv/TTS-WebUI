package launcher

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
)

// While one install step runs, every step request is refused with 409, a
// second click on the running step included, and the status reports the
// running step as running and not done, even when its files already exist
// (R2-3).
func TestStepsRefuseWhileAnotherStepRuns(t *testing.T) {
	dir := t.TempDir()
	if err := os.MkdirAll(filepath.Join(dir, "installer_scripts"), 0o755); err != nil {
		t.Fatal(err)
	}
	root, err := paths.New(dir)
	if err != nil {
		t.Fatal(err)
	}
	l := New(root)

	lg := newLog() // a download that has not finished
	l.setLog("download", lg)

	status := func() map[string]StepStatus {
		rec := httptest.NewRecorder()
		l.handleStatus().ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/steps/status", nil))
		var list []StepStatus
		if err := json.NewDecoder(rec.Body).Decode(&list); err != nil {
			t.Fatal(err)
		}
		out := map[string]StepStatus{}
		for _, s := range list {
			out[s.Step] = s
		}
		return out
	}
	if d := status()["download"]; d.Done || !d.Running {
		t.Fatalf("download while running: %+v, want running and not done", d)
	}

	for name, h := range map[string]http.Handler{
		"download": l.handleDownload(), "preflight": l.handlePreflight(), "update": l.handleUpdate(),
	} {
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/steps/"+name, strings.NewReader("")))
		if rec.Code != http.StatusConflict || !strings.Contains(rec.Body.String(), "download") {
			t.Errorf("%s while download runs: %d %q, want 409 naming download", name, rec.Code, rec.Body.String())
		}
	}

	lg.Close()
	rec := httptest.NewRecorder()
	l.handlePreflight().ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/steps/preflight", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("preflight after the download finished: %d %s", rec.Code, rec.Body.String())
	}
}
