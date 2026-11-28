package launcher_test

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/launcher"
	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
	"github.com/rsxdalv/TTS-WebUI/core/internal/server"
)

func notice(t *testing.T, srv *server.Server, token string) launcher.Notice {
	t.Helper()
	var n launcher.Notice
	resp := doRequest(t, srv, token, http.MethodGet, "/api/app/notice", "")
	if err := json.NewDecoder(resp.Body).Decode(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func writeFile(t *testing.T, path, body string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(body), 0o644); err != nil {
		t.Fatal(err)
	}
}

func exists(path string) bool { _, err := os.Stat(path); return err == nil }

// legacyFolder fills a test install with an env file and the markers.
func legacyFolder(t *testing.T, root paths.Root) {
	t.Helper()
	writeFile(t, filepath.Join(root.InstallerFiles(), "env", "python.txt"), "env")
	writeFile(t, root.MarkerFile(".gpu"), "NVIDIA\n")
	writeFile(t, root.MarkerFile(".git_version"), "abc\n")
	writeFile(t, root.MarkerFile(".preflight_ok"), "ok\n") // shared with the new layout: stays
	writeFile(t, filepath.Join(root.Dir(), "outputs", "a.wav"), "audio")
}

func TestMigrateAndRestoreRoundTrip(t *testing.T) {
	root, srv, token := newTestInstall(t)
	legacyFolder(t, root)

	if resp := doRequest(t, srv, token, http.MethodPost, "/api/app/migrate", ""); resp.StatusCode != http.StatusOK {
		t.Fatalf("migrate = %d", resp.StatusCode)
	}
	for _, p := range []string{root.InstallerFiles(), root.MarkerFile(".gpu"), root.MarkerFile(".git_version")} {
		if exists(p) {
			t.Errorf("%s is still there after migrate", p)
		}
	}
	for _, p := range []string{
		filepath.Join(root.Dir(), "legacy-backup", "installer_files", "env", "python.txt"),
		filepath.Join(root.Dir(), "legacy-backup", "markers", ".gpu"),
		root.MarkerFile(".preflight_ok"),
		filepath.Join(root.Dir(), "outputs", "a.wav"),
	} {
		if !exists(p) {
			t.Errorf("%s is missing after migrate", p)
		}
	}
	if n := notice(t, srv, token); n.Legacy || !n.Backup || n.Text == "" {
		t.Errorf("notice after migrate = %+v, want a backup notice on a new layout", n)
	}
	// The folder no longer counts as an old install: its steps are the new ones.
	var sts []launcher.StepStatus
	resp := doRequest(t, srv, token, http.MethodGet, "/api/steps/status", "")
	if err := json.NewDecoder(resp.Body).Decode(&sts); err != nil {
		t.Fatal(err)
	}
	for _, s := range sts {
		if s.Step == "mamba" || s.Step == "gpu" || s.Step == "install" {
			t.Errorf("step %q is still shown after migrate", s.Step)
		}
	}

	if resp := doRequest(t, srv, token, http.MethodPost, "/api/app/restore", ""); resp.StatusCode != http.StatusOK {
		t.Fatalf("restore = %d", resp.StatusCode)
	}
	for _, p := range []string{filepath.Join(root.InstallerFiles(), "env", "python.txt"), root.MarkerFile(".gpu"), root.MarkerFile(".git_version")} {
		if !exists(p) {
			t.Errorf("%s was not restored", p)
		}
	}
	if exists(filepath.Join(root.Dir(), "legacy-backup")) {
		t.Error("legacy-backup/ is left behind after restore")
	}
	if n := notice(t, srv, token); !n.Legacy || n.Backup {
		t.Errorf("notice after restore = %+v, want the old-env notice only", n)
	}
}

func TestMigrateRefusals(t *testing.T) {
	// A new folder has nothing to migrate or restore.
	_, srv, token := newFreshInstall(t)
	if resp := doRequest(t, srv, token, http.MethodPost, "/api/app/migrate", ""); resp.StatusCode != http.StatusBadRequest {
		t.Errorf("migrate on a new folder = %d, want 400", resp.StatusCode)
	}
	if resp := doRequest(t, srv, token, http.MethodPost, "/api/app/restore", ""); resp.StatusCode != http.StatusBadRequest {
		t.Errorf("restore without a backup = %d, want 400", resp.StatusCode)
	}

	// A second migrate does not overwrite a backup that is there.
	root, srv, token := newTestInstall(t)
	legacyFolder(t, root)
	if resp := doRequest(t, srv, token, http.MethodPost, "/api/app/migrate", ""); resp.StatusCode != http.StatusOK {
		t.Fatalf("migrate = %d", resp.StatusCode)
	}
	writeFile(t, filepath.Join(root.InstallerFiles(), "new", "x"), "x") // a folder that is legacy again
	if resp := doRequest(t, srv, token, http.MethodPost, "/api/app/migrate", ""); resp.StatusCode != http.StatusConflict {
		t.Errorf("second migrate = %d, want 409", resp.StatusCode)
	}
	// Restore does not write over an installer_files that exists.
	if resp := doRequest(t, srv, token, http.MethodPost, "/api/app/restore", ""); resp.StatusCode != http.StatusConflict {
		t.Errorf("restore over an existing installer_files = %d, want 409", resp.StatusCode)
	}
	if !exists(filepath.Join(root.Dir(), "legacy-backup", "installer_files", "env", "python.txt")) {
		t.Error("the backup was touched by a refused call")
	}
}
