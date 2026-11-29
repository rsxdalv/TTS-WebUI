//go:build !windows

package launcher

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
)

func writeRecord(t *testing.T, root paths.Root, rec appRecord) {
	t.Helper()
	data, _ := json.Marshal(rec)
	_ = os.MkdirAll(filepath.Dir(recordPath(root)), 0o755)
	if err := os.WriteFile(recordPath(root), data, 0o644); err != nil {
		t.Fatal(err)
	}
}

func TestSweepIgnoresARecordOfAnotherRoot(t *testing.T) {
	root, _ := paths.New(t.TempDir())
	writeRecord(t, root, appRecord{Root: "/somewhere/else", Groups: []groupRecord{{Name: "x", Pgid: os.Getpid()}}})
	if n := sweepOrphans(root); n != 0 {
		t.Fatalf("stopped %d processes for a record of another root", n)
	}
}
