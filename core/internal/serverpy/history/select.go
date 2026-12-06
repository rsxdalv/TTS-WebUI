package history

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	pathpkg "path"
	"path/filepath"
	"strings"
)

// mk builds a Gradio object marker, such as
// {"__gradio__": "Button", "props": {"value": "Saved"}}. Go cannot build a
// Gradio component, so the Python bridge does
// (tts_webui/core_bridge/gradio_resolve.py). That file accepts only the
// components and props it lists, so a new one has to be added there too.
func mk(kind string, props map[string]any) map[string]any {
	return map[string]any{"__gradio__": kind, "props": props}
}

// Select describes what a history view shows when the user picks an item: one
// marker (see mk) per output component, and "folder_root" as a plain value. p is
// the item's .png or .wav path. The keys are:
//
//   - bundle_name: Markdown, the generation folder;
//   - folder_root: the generation folder, which feeds delete and copy;
//   - audio: Audio, with the .wav path as value and label;
//   - image: Image, the .png, or no value;
//   - json: JSON, the item's .json (see Store.ItemJSON);
//   - npz: Textbox, the .npz path, not checked here (it feeds save-to-voices);
//   - delete, save_to_voices, open_folder: Button, visible;
//   - save_to_favorites: Button, hidden when the item is already in favorites/.
//
// An incomplete generation is still answered, so that a broken folder can be
// selected and deleted: a missing .wav (the audio keeps the path it would
// have), .json or .png is not an error. A .wav or .json that links elsewhere is
// an error; such a .png is just not shown.
func (s *Store) Select(p string) (map[string]any, error) {
	p = strings.ReplaceAll(p, "\\", "/")
	i := strings.LastIndexByte(p, '.')
	if i < 0 {
		return nil, invalidf("expected a .wav or .png path")
	}
	switch strings.ToLower(p[i:]) {
	case ".wav", ".png":
	default:
		return nil, invalidf("expected a .wav or .png path")
	}
	stem := p[:i]
	base := pathpkg.Base(stem)
	// The folder has to exist and to be inside a collection: that is where the
	// path rules are checked.
	_, segs, top, err := s.resolve(pathpkg.Dir(stem))
	if err != nil {
		return nil, err
	}
	if len(segs) < top+1 {
		return nil, invalidf("%q is not inside a generation directory", p)
	}
	folder := strings.Join(segs, "/")
	item := folder + "/" + base
	wav := item + ".wav"
	// The .wav may be missing (a broken generation): that is not an error,
	// but a file that leaves the collection is still refused.
	if _, _, _, err := s.resolve(wav); err != nil && !errors.Is(err, errNotFound) {
		return nil, err
	}
	meta, err := s.ItemJSON(wav)
	if err != nil {
		return nil, err
	}
	// The image is only shown when there is one: Rows lists every generation
	// folder, not only the ones with a picture.
	image := mk("Image", map[string]any{"value": nil})
	if _, _, _, err := s.resolve(item + ".png"); err == nil {
		image = mk("Image", map[string]any{"value": item + ".png"})
	}
	return map[string]any{
		"bundle_name":       mk("Markdown", map[string]any{"value": folder}),
		"folder_root":       folder,
		"audio":             mk("Audio", map[string]any{"value": wav, "label": wav}),
		"image":             image,
		"json":              mk("JSON", map[string]any{"value": json.RawMessage(meta)}),
		"npz":               mk("Textbox", map[string]any{"value": item + ".npz"}),
		"delete":            mk("Button", map[string]any{"visible": true}),
		"save_to_favorites": mk("Button", map[string]any{"visible": segs[0] != "favorites", "value": "Save to favorites"}),
		"save_to_voices":    mk("Button", map[string]any{"visible": true, "value": "Save to voices"}),
		"open_folder":       mk("Button", map[string]any{"visible": true}),
	}, nil
}

// SaveToVoices copies an item's .npz into voices/, replacing a file of the same
// name. The source must be a regular .npz inside a generation directory. A
// voices/ that is a link is refused, and the file is written through a temporary
// one.
func (s *Store) SaveToVoices(npz string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	abs, segs, top, err := s.resolve(npz)
	if err != nil {
		return err
	}
	if len(segs) < top+2 || !strings.EqualFold(pathpkg.Ext(segs[len(segs)-1]), ".npz") {
		return invalidf("%q is not an .npz file inside a generation directory", npz)
	}
	fi, err := os.Lstat(abs)
	if err != nil || !fi.Mode().IsRegular() {
		return fmt.Errorf("%w: %s", errNotFound, npz)
	}
	rootReal, err := filepath.EvalSymlinks(s.opts.Root)
	if err != nil {
		return err
	}
	vdir := filepath.Join(rootReal, "voices")
	if vi, err := os.Lstat(vdir); err == nil && vi.Mode()&os.ModeSymlink != 0 {
		return invalidf("voices/ is a link")
	}
	if err := os.MkdirAll(vdir, 0o755); err != nil {
		return err
	}
	in, err := os.Open(abs)
	if err != nil {
		return err
	}
	defer in.Close()
	tmp, err := os.CreateTemp(vdir, ".save-*.tmp")
	if err != nil {
		return err
	}
	if _, err = io.Copy(tmp, in); err == nil {
		err = tmp.Close()
	} else {
		_ = tmp.Close()
	}
	if err == nil {
		err = os.Rename(tmp.Name(), filepath.Join(vdir, segs[len(segs)-1]))
	}
	if err != nil {
		_ = os.Remove(tmp.Name())
	}
	return err
}
