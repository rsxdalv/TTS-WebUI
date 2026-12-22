package paths

import (
	"os"
	"path/filepath"
	"testing"
)

func TestFollowLink(t *testing.T) {
	dir := t.TempDir()
	link := filepath.Join(dir, "config.json")
	if got := FollowLink(link); got != link {
		t.Errorf("missing file: %q", got)
	}
	// The target does not exist yet, as on a container's first start.
	if err := os.Symlink(filepath.Join("data", "config.json"), link); err != nil {
		t.Skip("cannot make symbolic links here:", err)
	}
	if got, want := FollowLink(link), filepath.Join(dir, "data", "config.json"); got != want {
		t.Errorf("FollowLink = %q, want %q", got, want)
	}
}
