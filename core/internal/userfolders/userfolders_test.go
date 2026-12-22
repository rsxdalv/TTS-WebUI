package userfolders_test

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/history"
	"github.com/rsxdalv/TTS-WebUI/core/internal/userfolders"
)

func write(t *testing.T, path, body string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(body), 0o644); err != nil {
		t.Fatal(err)
	}
}

func read(path string) string {
	b, _ := os.ReadFile(path)
	return string(b)
}

func TestLinkWritesLandInTheUserFolder(t *testing.T) {
	root, user := filepath.Join(t.TempDir(), "app data"), filepath.Join(t.TempDir(), "TTS WebUI")
	if err := userfolders.Link(root, user); err != nil {
		t.Fatal(err)
	}
	for _, name := range userfolders.Linked {
		write(t, filepath.Join(root, name, "f.txt"), name)
		if got := read(filepath.Join(user, name, "f.txt")); got != name {
			t.Errorf("%s: user folder has %q", name, got)
		}
	}
	// A second start changes nothing.
	if err := userfolders.Link(root, user); err != nil {
		t.Fatal(err)
	}
	// A deleted target comes back.
	if err := os.RemoveAll(user); err != nil {
		t.Fatal(err)
	}
	if err := userfolders.Link(root, user); err != nil {
		t.Fatal(err)
	}
	write(t, filepath.Join(root, "outputs", "again.txt"), "x")
}

func TestLinkLeavesExistingFolders(t *testing.T) {
	root, user := t.TempDir(), t.TempDir()
	write(t, filepath.Join(root, "outputs", "old.txt"), "old")
	if err := userfolders.Link(root, user); err != nil {
		t.Fatal(err)
	}
	if read(filepath.Join(root, "outputs", "old.txt")) != "old" {
		t.Error("existing outputs changed")
	}
	if _, err := os.Stat(filepath.Join(user, "outputs")); err == nil {
		t.Error("an existing folder was linked anyway")
	}
}

// History refuses links below a collection, and has to follow the ones Link makes.
func TestHistoryThroughLinks(t *testing.T) {
	root, user := t.TempDir(), t.TempDir()
	if err := userfolders.Link(root, user); err != nil {
		t.Fatal(err)
	}
	for _, f := range []string{"a.wav", "a.png", "a.json"} {
		write(t, filepath.Join(root, "outputs", "a", f), "{}")
	}
	s := history.New(history.Options{Root: root, Token: "tok"})

	if it, err := s.Items("outputs"); err != nil || len(it) != 1 || it[0] != "outputs/a/a.png" {
		t.Fatalf("items: %v %v", it, err)
	}
	if rows, err := s.Rows("outputs"); err != nil || len(rows) != 1 {
		t.Fatalf("rows: %v %v", rows, err)
	}
	if b, err := s.ItemJSON("outputs/a/a.wav"); err != nil || string(b) != "{}" {
		t.Fatalf("json: %q %v", b, err)
	}
	if _, err := s.Copy("outputs/a", "favorites"); err != nil {
		t.Fatalf("copy to favorites: %v", err)
	}
	if err := s.CreateCollection("mine"); err != nil {
		t.Fatalf("create collection: %v", err)
	}
	if _, err := s.Copy("favorites/a", "collections/mine"); err != nil {
		t.Fatalf("copy to a collection: %v", err)
	}
	if read(filepath.Join(user, "collections", "mine", "a", "a.wav")) != "{}" {
		t.Error("the copy is not in the user folder")
	}
	if c, err := s.Collections(); err != nil || len(c) != 3 {
		t.Fatalf("collections: %v %v", c, err)
	}
	if err := s.Delete("collections/mine/a"); err != nil {
		t.Fatalf("delete in a collection: %v", err)
	}
	if err := s.Delete("outputs/a"); err != nil {
		t.Fatalf("delete: %v", err)
	}
	if _, err := os.Stat(filepath.Join(user, "outputs", "a")); err == nil {
		t.Error("still there after delete")
	}
}
