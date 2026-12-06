package launcher

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
)

// newTestRoot creates a minimal install root in a temp directory.
// It creates installer_scripts/ so paths.New succeeds.
func newTestRoot(t *testing.T) paths.Root {
	t.Helper()
	dir := t.TempDir()
	if err := os.MkdirAll(filepath.Join(dir, "installer_scripts"), 0o755); err != nil {
		t.Fatalf("mkdir installer_scripts: %v", err)
	}
	root, err := paths.New(dir)
	if err != nil {
		t.Fatalf("paths.New: %v", err)
	}
	return root
}

func TestDownloadDone(t *testing.T) {
	root := newTestRoot(t)
	if !downloadDone(root) {
		t.Fatal("expected downloadDone=true after installer_scripts/ created")
	}
}

func TestDownloadDone_Missing(t *testing.T) {
	dir := t.TempDir()
	// Deliberately create a root without installer_scripts/ by bypassing paths.New.
	root := paths.Root{}
	_ = root // paths.Root is unexported-field, but we can test via a dir that later loses it.

	// Use a fresh dir with installer_scripts/ but then remove it.
	if err := os.MkdirAll(filepath.Join(dir, "installer_scripts"), 0o755); err != nil {
		t.Fatal(err)
	}
	r, _ := paths.New(dir)
	if err := os.RemoveAll(filepath.Join(dir, "installer_scripts")); err != nil {
		t.Fatal(err)
	}
	if downloadDone(r) {
		t.Fatal("expected downloadDone=false when installer_scripts/ removed")
	}
}

func TestPreflightDone(t *testing.T) {
	root := newTestRoot(t)
	if preflightDone(root) {
		t.Fatal("expected preflightDone=false initially")
	}
	if err := os.WriteFile(root.MarkerFile(".preflight_ok"), []byte("ok\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if !preflightDone(root) {
		t.Fatal("expected preflightDone=true after writing marker")
	}
}
