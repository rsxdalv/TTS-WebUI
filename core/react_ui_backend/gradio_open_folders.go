package react_ui_backend

// Folder-open buttons that the Go core answers itself, so a page does not start
// an engine (tens of seconds, a GPU model's venv) just to open a folder.
//
// The window opens on the machine this program runs on, so a request that did
// not come to a loopback host (LAN mode, a port mapping) is refused, like
// /api/go-data/outputs-open. The folder is fixed by the api name; no path comes
// from the request.

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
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

// openRootFolder returns an endpoint that opens <install root>/<elem...>. The
// folder is made first: the engine's own voice list makes it on first use, and
// a button that fails on a fresh install is worse than an empty window.
func openRootFolder(elem ...string) endpointFn {
	return func(c *gradioCall, _ any) (any, error) {
		if !loopbackHost(c.selfHost) {
			return nil, errOpenNotLocal
		}
		dir := filepath.Join(append([]string{c.route.root}, elem...)...)
		if err := os.MkdirAll(dir, 0o755); err != nil {
			return nil, err
		}
		if err := openInFileManager(dir); err != nil {
			return nil, err
		}
		return []any{}, nil
	}
}
