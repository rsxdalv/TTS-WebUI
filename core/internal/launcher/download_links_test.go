package launcher

import (
	"archive/zip"
	"context"
	"os"
	"path/filepath"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/userfolders"
)

// The app zip has entries under collections/, which in a winget install is a
// link into the user's folder by the time the zip is unpacked.
func TestExtractZipThroughUserFolderLinks(t *testing.T) {
	dest, user := t.TempDir(), t.TempDir()
	if err := userfolders.Link(dest, user); err != nil {
		t.Fatal(err)
	}
	zp := filepath.Join(t.TempDir(), "a.zip")
	f, err := os.Create(zp)
	if err != nil {
		t.Fatal(err)
	}
	w := zip.NewWriter(f)
	for _, name := range []string{"collections/", "outputs/", "collections/sample/a.txt", "tts_webui/x.py"} {
		e, err := w.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		if name[len(name)-1] != '/' {
			if _, err := e.Write([]byte("x")); err != nil {
				t.Fatal(err)
			}
		}
	}
	if err := w.Close(); err != nil {
		t.Fatal(err)
	}
	f.Close()

	if err := extractZip(context.Background(), zp, dest, newLog()); err != nil {
		t.Fatal(err)
	}
	for _, p := range []string{filepath.Join(user, "collections", "sample", "a.txt"), filepath.Join(dest, "tts_webui", "x.py")} {
		if _, err := os.Stat(p); err != nil {
			t.Error(err)
		}
	}
}
