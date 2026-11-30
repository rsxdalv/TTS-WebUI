package audiocpp

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform"
)

// RuntimeRecord is what was there when the runtime was removed (RemoveRuntime), kept next to the models so
// RestoreRuntime can download the same build again: the undo of a removal.
type RuntimeRecord struct {
	// Label is the runtime as the page names it: "audio.cpp v0.9.6 · vulkan".
	Label   string `json:"label"`
	Version string `json:"version"`
	// Row is the build (cpu, vulkan, cuda ...): the part the models cannot tell.
	Row    string `json:"row"`
	SHA256 string `json:"sha256,omitempty"`
	// Bytes is what the runtime took on disk.
	Bytes     int64  `json:"bytes"`
	RemovedAt string `json:"removed_at"`
}

// ErrNothingToRestore is RestoreRuntime when no runtime was removed (or it was installed again since).
var ErrNothingToRestore = errors.New("there is no removed audio.cpp runtime to restore")

func (p *Platform) recordFile() string { return filepath.Join(p.Dir(), "runtime-removed.json") }

// RemovedRuntime is the record RemoveRuntime left, if the runtime is not installed.
func (p *Platform) RemovedRuntime() (RuntimeRecord, bool) {
	b, err := os.ReadFile(p.recordFile())
	if err != nil {
		return RuntimeRecord{}, false
	}
	var r RuntimeRecord
	if json.Unmarshal(b, &r) != nil || r.Row == "" {
		return RuntimeRecord{}, false
	}
	return r, true
}

// writeRecord notes the installed runtime before it is removed; nothing is written for one that was never
// completely installed (platform.json is its proof: there is no build to name).
func (p *Platform) writeRecord() error {
	st, ok := p.Info()
	if !ok {
		return nil
	}
	r := RuntimeRecord{
		Label: fmt.Sprintf("audio.cpp %s · %s", st.Version, st.Row), Version: st.Version, Row: st.Row, SHA256: st.SHA256,
		Bytes: dirSize(p.BinDir()) + dirSize(p.ServerDir()), RemovedAt: time.Now().UTC().Format(time.RFC3339),
	}
	b, _ := json.MarshalIndent(r, "", "  ")
	return os.WriteFile(p.recordFile(), b, 0o644)
}

func dirSize(dir string) (n int64) {
	_ = filepath.WalkDir(dir, func(_ string, d fs.DirEntry, err error) error {
		if err == nil && !d.IsDir() && d.Type()&fs.ModeSymlink == 0 {
			if info, err := d.Info(); err == nil {
				n += info.Size()
			}
		}
		return nil
	})
	return n
}

// RestoreRuntime installs again the runtime RemoveRuntime removed: the same build (row) it was. It downloads it
// (the version this app pins: when that is not the one removed, it says so), leaves the models alone, and forgets
// the record once the runtime is installed. It can be run again after a cancel or a failure.
func (p *Platform) RestoreRuntime(ctx context.Context, emit platform.Emit) error {
	rec, ok := p.RemovedRuntime()
	if !ok {
		return ErrNothingToRestore
	}
	if p.Status(ctx).Ready {
		_ = os.Remove(p.recordFile())
		emit("The audio.cpp runtime is installed already")
		return nil
	}
	if rec.Version != Version && p.archive == nil {
		emit(fmt.Sprintf("This version of the app pins audio.cpp %s, not %s: installing %s", Version, rec.Version, Version))
	}
	emit("Restoring " + rec.Label)
	if err := p.WithRow(rec.Row).Install(ctx, emit); err != nil {
		return err
	}
	_ = os.Remove(p.recordFile())
	return nil
}
