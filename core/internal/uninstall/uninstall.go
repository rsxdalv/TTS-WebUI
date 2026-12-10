// Package uninstall removes what TTS WebUI downloaded into an install folder and
// can download again: the engines and their models. What the user made or typed in
// (outputs, voices, settings, API keys) is never listed.
package uninstall

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
)

// removable lists the folders that go, relative to the install root. It names each
// one: platforms/ also holds the user's cloud API keys and endpoints, and
// data/models can hold voice models the user trained or copied in.
var removable = []struct{ what, rel string }{
	{"Engine environments", ".venvs"},
	{"Download cache", "cache"},
	{"uv and its Pythons", "platforms/uv"},
	{"audio.cpp and its models", "platforms/audiocpp"},
	{"ONNX runtime and its models", "platforms/onnx"},
	{"eSpeak", "platforms/espeak"},
	{"Engine source code", "engine-repos"},
	{"Model cache inside the install", "data/model-cache"},
	{"Temporary files", "temp"},
}

// ErrNoInstall means the folder does not hold a TTS WebUI install, so nothing in
// it may be deleted: names like cache/ and temp/ are common elsewhere.
var ErrNoInstall = errors.New("no TTS WebUI install found")

// Item is one folder that can be removed.
type Item struct {
	What  string
	Path  string
	Bytes int64
}

// Plan lists the removable folders that exist under root, with their sizes.
func Plan(root paths.Root) ([]Item, error) {
	if st, err := os.Stat(root.InstallerScripts()); err != nil || !st.IsDir() {
		return nil, fmt.Errorf("%w in %s", ErrNoInstall, root.Dir())
	}
	var items []Item
	for _, r := range removable {
		p := filepath.Join(root.Dir(), filepath.FromSlash(r.rel))
		if _, err := os.Lstat(p); err != nil {
			continue
		}
		items = append(items, Item{What: r.what, Path: p, Bytes: size(p)})
	}
	return items, nil
}

// Remove deletes the items. It goes on after a failure (a file in use) and returns
// all of them. A symlink or junction is removed itself, not what it points to.
func Remove(items []Item) error {
	var errs []error
	for _, it := range items {
		if err := os.RemoveAll(it.Path); err != nil {
			errs = append(errs, err)
		}
	}
	return errors.Join(errs...)
}

// size adds up the regular files under dir; what cannot be read counts as nothing.
func size(dir string) (n int64) {
	_ = filepath.WalkDir(dir, func(_ string, d fs.DirEntry, err error) error {
		if err == nil && d.Type().IsRegular() {
			if info, err := d.Info(); err == nil {
				n += info.Size()
			}
		}
		return nil
	})
	return n
}
