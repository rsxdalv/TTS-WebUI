package launcher

// A release binary carries the app's files (internal/bundle) and writes them
// into the install folder, so it needs no installer zip: its web pages and
// Python files are always the ones it was built with. It is updated by replacing
// the binary (release_update.go).

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
)

// WithBundle gives the launcher the zip of the app's files that the binary carries.
func WithBundle(payload []byte) Option { return func(o *options) { o.bundle = payload } }

// bundleInfo reads the archive.json inside the zip.
func bundleInfo(r *zip.Reader) (archiveInfo, error) {
	b, err := r.Open(archiveMarker)
	if err != nil {
		return archiveInfo{}, fmt.Errorf("the bundled files have no %s: %w", archiveMarker, err)
	}
	defer b.Close()
	var a archiveInfo
	if err := json.NewDecoder(b).Decode(&a); err != nil || a.Commit == "" {
		return archiveInfo{}, fmt.Errorf("the bundled %s is not an archive description", archiveMarker)
	}
	return a, nil
}

// UnpackBundle writes the bundled files into the install folder unless they are
// there already (its archive.json names the same commit, and engine-repos/,
// which `tts-webui remove-engines` deletes, is still there). Like an update from
// the zip, it overwrites the files it brings and leaves everything else, so
// outputs, config.json and .env stay. A git clone is never written to. A plain
// build does nothing.
func (l *Launcher) UnpackBundle(ctx context.Context) error {
	if l.opts.bundle == nil {
		return nil
	}
	r, err := zip.NewReader(bytes.NewReader(l.opts.bundle), int64(len(l.opts.bundle)))
	if err != nil {
		return fmt.Errorf("opening the bundled files: %w", err)
	}
	want, err := bundleInfo(r)
	if err != nil {
		return err
	}
	have, ok := readArchiveInfo(l.root)
	_, repos := os.Stat(filepath.Join(l.root.Dir(), "engine-repos"))
	if ok && have.Commit == want.Commit && downloadDone(l.root) && repos == nil {
		return nil
	}
	if !ok {
		if _, err := os.Stat(filepath.Join(l.root.Dir(), ".git")); err == nil {
			slog.Warn("this folder is a git clone, so the files in this program are not written over it", "root", l.root.Dir())
			return nil
		}
	}
	slog.Info("unpacking the app", "root", l.root.Dir(), "version", short(want.Commit))
	return l.extractBundle(ctx, newLog())
}

// extractBundle writes every bundled file, whatever is there.
func (l *Launcher) extractBundle(ctx context.Context, lg *Log) error {
	r, err := zip.NewReader(bytes.NewReader(l.opts.bundle), int64(len(l.opts.bundle)))
	if err != nil {
		return fmt.Errorf("opening the bundled files: %w", err)
	}
	if err := os.MkdirAll(l.root.Dir(), 0o755); err != nil {
		return err
	}
	return extractEntries(ctx, r.File, l.root.Dir(), lg)
}
