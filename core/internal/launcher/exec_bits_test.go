package launcher

import (
	"archive/zip"
	"context"
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

// The Go Download keeps the permission bits of zip entries made on Unix, never
// more than 0777, and gives everything else 0644 (R2-2).
func TestExtractKeepsZipPermissionBits(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("permission bits are a Linux and macOS matter")
	}
	dir := t.TempDir()
	zipPath := filepath.Join(dir, "r.zip")
	zf, err := os.Create(zipPath)
	if err != nil {
		t.Fatal(err)
	}
	zw := zip.NewWriter(zf)
	add := func(name string, mode os.FileMode, unix bool) {
		h := &zip.FileHeader{Name: name, Method: zip.Deflate}
		if unix {
			h.SetMode(mode)
		}
		w, err := zw.CreateHeader(h)
		if err != nil {
			t.Fatal(err)
		}
		_, _ = w.Write([]byte("x"))
	}
	add("start_tts_webui.sh", 0o755, true)
	add("installer_scripts/init_app.sh", 0o755, true)
	add("README.md", 0o644, true)
	add("suid.sh", os.ModeSetuid|0o755, true)
	add("windows-made.txt", 0, false)
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	zf.Close()

	dest := filepath.Join(dir, "out")
	if err := extractZip(context.Background(), zipPath, dest, newLog()); err != nil {
		t.Fatal(err)
	}
	for name, want := range map[string]os.FileMode{
		"start_tts_webui.sh": 0o755, "installer_scripts/init_app.sh": 0o755, "README.md": 0o644,
		"suid.sh": 0o755, "windows-made.txt": 0o644,
	} {
		info, err := os.Stat(filepath.Join(dest, filepath.FromSlash(name)))
		if err != nil {
			t.Fatal(err)
		}
		if got := info.Mode() & (os.ModePerm | os.ModeSetuid | os.ModeSetgid | os.ModeSticky); got != want {
			t.Errorf("%s: mode %v, want %v", name, got, want)
		}
	}
}
