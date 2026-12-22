// Package userfolders puts the user's generated audio somewhere they can see it
// when the install folder is hidden away: outputs/, favorites/ and collections/
// in the install folder become links into Music\TTS WebUI, so everything keeps
// using the same relative paths. See documentation/core-rewrite/INSTALL-LAYOUT.md.
package userfolders

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
)

// Linked are the folders of the install folder that live in the user's folder.
var Linked = []string{"outputs", "favorites", "collections"}

// EnvDir overrides where Dir points.
const EnvDir = "TTS_WEBUI_USER_DIR"

// Dir is where the user's audio goes: $TTS_WEBUI_USER_DIR, else "TTS WebUI" in
// the Music folder, wherever the user has moved that.
func Dir() (string, error) {
	if d := os.Getenv(EnvDir); d != "" {
		return filepath.Abs(d)
	}
	music, err := musicDir()
	if err != nil {
		return "", fmt.Errorf("finding the Music folder: %w", err)
	}
	return filepath.Join(music, "TTS WebUI"), nil
}

// Link makes each of Linked under root a link to the folder of the same name
// under userDir. Anything already at root/<name> is left as it is. A link whose
// target was deleted gets the target back. Where a link cannot be made, a plain
// folder is made instead, and the returned error says so; the app works either
// way.
func Link(root, userDir string) error {
	if err := os.MkdirAll(root, 0o755); err != nil {
		return err
	}
	var errs []error
	for _, name := range Linked {
		if err := linkOne(filepath.Join(root, name), filepath.Join(userDir, name)); err != nil {
			errs = append(errs, fmt.Errorf("%s: %w", name, err))
		}
	}
	return errors.Join(errs...)
}

func linkOne(link, target string) error {
	_, err := os.Lstat(link)
	if err == nil {
		// Ours from an earlier start: bring back a target the user deleted,
		// or nothing could be written.
		if t, err := os.Readlink(link); err == nil && filepath.Clean(t) == filepath.Clean(target) {
			return os.MkdirAll(target, 0o755)
		}
		return nil
	}
	if !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	err = os.MkdirAll(target, 0o755)
	if err == nil {
		err = makeLink(link, target)
	}
	if err != nil {
		if mk := os.MkdirAll(link, 0o755); mk != nil {
			return errors.Join(err, mk)
		}
		return fmt.Errorf("kept inside the install folder, could not link to %s: %w", target, err)
	}
	return nil
}
