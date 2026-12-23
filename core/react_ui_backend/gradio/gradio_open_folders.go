package gradio

// open_folder: the "open folder" buttons of the pages (voices, models, ...) that
// the Go core answers itself, so a page does not start an engine (tens of
// seconds, a GPU model's venv) just to open a folder.
//
//	POST /api/gradio/open_folder   {"path": "voices/tortoise"}
//
// path is a folder below the install folder. It is refused, never repaired, when
// it could leave it: no ".." (or an element that Windows would read as one, such
// as ".. " or "..."), no absolute path, no drive letter, no UNC path. The folder
// is made if it is missing (an engine makes its own on first use, and a button
// that fails on a fresh install is worse than an empty window). A symlink the
// user made inside the install folder is followed: only the request is untrusted.
//
// The window opens on the machine this program runs on, so a request that did
// not come to a loopback host (LAN mode, a port mapping) is refused, like
// /api/go-data/outputs-open.

import (
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/loopback"
	"github.com/rsxdalv/TTS-WebUI/core/internal/share"
)

// openInFileManager starts the platform's folder opener without waiting for it.
// It is a variable so a test does not open windows. explorer exits 1 on success,
// so the exit status is not looked at.
var openInFileManager = func(dir string) error {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		cmd = exec.Command("explorer", dir)
	case "darwin":
		cmd = exec.Command("open", "--", dir)
	default:
		cmd = exec.Command("xdg-open", dir)
	}
	if err := cmd.Start(); err != nil {
		return err
	}
	go func() { _ = cmd.Wait() }()
	return nil
}

var errOpenNotLocal = errors.New("opening a folder is only available on this computer")

// maxSubPath bounds the request; no folder of the install is named this long.
const maxSubPath = 1024

// subPathUnder joins a request's sub path below root, or says why it is refused.
// The check is on the text, before the disk is touched: the result is always
// root plus plain folder names.
func subPathUnder(root, sub string) (string, error) {
	if sub == "" || len(sub) > maxSubPath {
		return "", fmt.Errorf("path must be 1 to %d characters", maxSubPath)
	}
	for _, r := range sub {
		if r < 0x20 || r == 0x7f {
			return "", errors.New("path has a control character")
		}
	}
	// Either slash separates; Windows pages send "voices\tortoise" as readily.
	norm := strings.ReplaceAll(sub, `\`, "/")
	if strings.HasPrefix(norm, "/") {
		return "", errors.New("path must be below the install folder, not absolute")
	}
	if strings.Contains(norm, ":") {
		return "", errors.New("path must not have a drive or a stream name")
	}
	norm = strings.TrimSuffix(norm, "/")
	parts := strings.Split(norm, "/")
	for _, p := range parts {
		switch {
		case p == "":
			return "", errors.New("path has an empty folder name")
		case strings.TrimRight(p, ". ") != p:
			// ".", "..", ".. " and "..." (Windows drops trailing dots and
			// spaces, so ".. " is "..") and any name that ends in them.
			return "", errors.New("path must not climb out of the install folder")
		}
	}
	rel := filepath.FromSlash(strings.Join(parts, "/"))
	if !filepath.IsLocal(rel) {
		return "", errors.New("path must be below the install folder")
	}
	return filepath.Join(root, rel), nil
}

// openFolder is the open_folder endpoint.
func openFolder(c *gradioCall, params any) (any, error) {
	if !loopback.Host(c.selfHost) || (c.ctx != nil && share.IsVisitor(c.ctx)) {
		return nil, errOpenNotLocal
	}
	f, err := fields(params, "path")
	if err != nil {
		return nil, err
	}
	sub, ok := f["path"].(string)
	if !ok {
		return nil, errors.New(`body must be {"path": "<folder below the install folder>"}`)
	}
	dir, err := subPathUnder(c.route.root, sub)
	if err != nil {
		return nil, err
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, err
	}
	if st, err := os.Stat(dir); err != nil || !st.IsDir() {
		return nil, fmt.Errorf("%q is not a folder", sub)
	}
	if err := openInFileManager(dir); err != nil {
		return nil, err
	}
	return []any{}, nil
}
