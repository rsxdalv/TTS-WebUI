package onnx

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform"
)

// RuntimeRecord is what was there when the runtime was removed (RemoveRuntime), kept next to the models so
// RestoreRuntime can download the same engines again: the undo of a removal.
// It is runtime-removed.json, which react_ui_backend's disk route (Settings >
// Storage) also reads and reports as "removed", so the JSON names are shared.
type RuntimeRecord struct {
	// Label is the runtime as the page names it: "sherpa-onnx v1.13.8", with "+ v2.0.3" for another engine.
	Label string `json:"label"`
	// Engines are the other versions installed beside the default one (runtimes/<version>).
	Engines []string `json:"engines,omitempty"`
	// Bytes is what the runtime took on disk.
	Bytes     int64  `json:"bytes"`
	RemovedAt string `json:"removed_at"`
}

// ErrNothingToRestore is RestoreRuntime when no runtime was removed (or it was installed again since).
var ErrNothingToRestore = errors.New("there is no removed sherpa-onnx runtime to restore")

func (p *Platform) recordFile() string { return filepath.Join(p.Dir(), "runtime-removed.json") }

// RemovedRuntime is the record RemoveRuntime left, if the runtime is not installed.
func (p *Platform) RemovedRuntime() (RuntimeRecord, bool) {
	b, err := os.ReadFile(p.recordFile())
	if err != nil {
		return RuntimeRecord{}, false
	}
	var r RuntimeRecord
	if json.Unmarshal(b, &r) != nil || r.Label == "" {
		return RuntimeRecord{}, false
	}
	return r, true
}

// installedEngines are the versions beside the default one that are unpacked (their engine.json is there).
func (p *Platform) installedEngines() []string {
	ents, _ := os.ReadDir(filepath.Join(p.Dir(), "runtimes"))
	var out []string
	for _, e := range ents {
		if e.IsDir() {
			if _, err := os.Stat(p.engineMarker(e.Name())); err == nil {
				out = append(out, e.Name())
			}
		}
	}
	sort.Strings(out)
	return out
}

// writeRecord notes the installed runtime before it is removed; nothing is written for one that was never
// completely installed.
func (p *Platform) writeRecord() error {
	st, ok := p.Info()
	if !ok {
		return nil
	}
	r := RuntimeRecord{Label: st.Runtime, Engines: p.installedEngines(), RemovedAt: time.Now().UTC().Format(time.RFC3339),
		Bytes: dirSize(p.RuntimeDir()) + dirSize(filepath.Join(p.Dir(), "runtimes"))}
	if r.Label == "" {
		r.Label = "sherpa-onnx " + RuntimeVersion
	}
	for _, v := range r.Engines {
		r.Label += " + " + v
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

// neededEngines are the engines to install again: the ones that were there, and the ones the installed models
// say they run on (the record can be missing a version, a model cannot).
func (p *Platform) neededEngines(rec RuntimeRecord) []string {
	seen := map[string]bool{}
	var out []string
	add := func(v string) {
		if v != "" && v != RuntimeVersion && !seen[v] {
			seen[v] = true
			out = append(out, v)
		}
	}
	for _, v := range rec.Engines {
		add(v)
	}
	for _, m := range p.allModels() {
		add(m.engine())
	}
	sort.Strings(out)
	return out
}

// RestoreRuntime installs again what RemoveRuntime removed: the default engine, and every other one that was
// there or that an installed model needs. The models are left alone. An engine that is ready is not downloaded
// again. It can be run again after a cancel or a failure of the default engine. Install forgets the record as soon
// as that engine is in, so after a cancel or a failure in another engine there is nothing left to restore from
// (no model kind runs on another engine today).
func (p *Platform) RestoreRuntime(ctx context.Context, emit platform.Emit) error {
	rec, ok := p.RemovedRuntime()
	if !ok {
		return ErrNothingToRestore
	}
	emit("Restoring " + rec.Label)
	if !p.Status(ctx).Ready {
		if err := p.Install(ctx, emit); err != nil {
			return err
		}
	}
	var failed []string
	for _, v := range p.neededEngines(rec) {
		if p.engineReady(ctx, v).Ready {
			continue
		}
		if err := p.InstallEngine(ctx, v, emit); err != nil {
			if ctx.Err() != nil {
				return ctx.Err()
			}
			emit(fmt.Sprintf("Failed to install sherpa-onnx %s: %v", v, err))
			failed = append(failed, v)
		}
	}
	if len(failed) > 0 {
		return fmt.Errorf("sherpa-onnx %s could not be installed (restore again to retry)", strings.Join(failed, ", "))
	}
	_ = os.Remove(p.recordFile())
	return nil
}
