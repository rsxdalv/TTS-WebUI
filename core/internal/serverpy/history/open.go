package history

import (
	"os"
	"os/exec"
	"runtime"
)

// OpenFolder opens a folder of a collection in the desktop's file manager: the
// collection itself ("outputs", "favorites", "collections/<name>") or one of
// its generation folders. It is the "Open folder" action of the History pages.
//
// The path goes through the same checks as every other one (no "..", no
// symlink that leaves the collection) and must be a folder: a file is never
// handed to the desktop opener (on Windows `explorer <file>` would run it).
// The window opens on the machine this program runs on, so the caller must
// only offer it to someone sitting at that machine (core/react_ui_backend
// serves its open and delete routes to local pages only).
func (s *Store) OpenFolder(rel string) error {
	abs, _, _, err := s.resolve(rel)
	if err != nil {
		return err
	}
	if fi, err := os.Stat(abs); err != nil || !fi.IsDir() {
		return invalidf("%q is not a folder", rel)
	}
	s.opts.Logf("history: open %s", rel)
	return openFileManager(abs)
}

// openFileManager starts the platform's folder opener without waiting for it.
// It is a variable so a test does not open windows. explorer exits 1 on
// success, so the exit status is not looked at.
var openFileManager = func(dir string) error {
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
