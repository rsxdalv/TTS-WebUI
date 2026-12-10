package uninstall

import (
	"errors"
	"os"
	"path/filepath"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
)

func write(t *testing.T, base, rel string) string {
	t.Helper()
	p := filepath.Join(base, filepath.FromSlash(rel))
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(p, []byte("12345"), 0o644); err != nil {
		t.Fatal(err)
	}
	return p
}

func rootOf(t *testing.T, dir string) paths.Root {
	t.Helper()
	r, err := paths.New(dir)
	if err != nil {
		t.Fatal(err)
	}
	return r
}

func TestRemoveTakesEnginesAndKeepsTheUsersFiles(t *testing.T) {
	dir := t.TempDir()
	write(t, dir, "installer_scripts/x")
	gone := []string{
		write(t, dir, ".venvs/bark/entry.json"),
		write(t, dir, "cache/wheel"),
		write(t, dir, "platforms/uv/bin/uv.exe"),
		write(t, dir, "platforms/audiocpp/models/m.gguf"),
		write(t, dir, "platforms/onnx/models/m.onnx"),
		write(t, dir, "data/model-cache/huggingface/blob"),
		write(t, dir, "engine-repos/a/setup.py"),
		write(t, dir, "temp/scratch"),
	}
	kept := []string{
		write(t, dir, "outputs/a.wav"),
		write(t, dir, "voices/me.npz"),
		write(t, dir, "favorites/a.wav"),
		write(t, dir, "config.json"),
		write(t, dir, ".env"),
		write(t, dir, "data/models/rvc/checkpoints/mine.pth"),
		write(t, dir, "data/sqlite/db"),
		write(t, dir, "platforms/openai/endpoints.json"),
		write(t, dir, "platforms/minimax/key.json"),
		write(t, dir, "installer_scripts/x"),
	}

	items, err := Plan(rootOf(t, dir))
	if err != nil {
		t.Fatal(err)
	}
	var total int64
	for _, it := range items {
		total += it.Bytes
	}
	if want := int64(5 * len(gone)); total != want {
		t.Errorf("total = %d bytes, want %d", total, want)
	}
	if err := Remove(items); err != nil {
		t.Fatal(err)
	}
	for _, p := range gone {
		if _, err := os.Stat(p); err == nil {
			t.Errorf("still there: %s", p)
		}
	}
	for _, p := range kept {
		if _, err := os.Stat(p); err != nil {
			t.Errorf("deleted: %s", p)
		}
	}
}

func TestPlanRefusesAFolderThatIsNoInstall(t *testing.T) {
	dir := t.TempDir()
	write(t, dir, "cache/something-of-someone-else")
	if _, err := Plan(rootOf(t, dir)); !errors.Is(err, ErrNoInstall) {
		t.Errorf("err = %v, want ErrNoInstall", err)
	}
}

// A linked folder inside a removed one must not take its target with it.
func TestRemoveDoesNotFollowLinks(t *testing.T) {
	dir, outside := t.TempDir(), t.TempDir()
	write(t, dir, "installer_scripts/x")
	write(t, dir, "cache/a")
	precious := write(t, outside, "models/keep.bin")
	if err := os.Symlink(outside, filepath.Join(dir, "cache", "link")); err != nil {
		t.Skip("cannot create a symlink here:", err)
	}
	items, err := Plan(rootOf(t, dir))
	if err != nil {
		t.Fatal(err)
	}
	if err := Remove(items); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(precious); err != nil {
		t.Errorf("the link's target was deleted: %v", err)
	}
}
