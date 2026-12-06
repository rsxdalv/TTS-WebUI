package supervise

import (
	"fmt"
	"os/exec"
	"runtime"
)

// OpenURL opens url in the system default browser. It is the default
// Config.Opener. On Windows the URL goes through cmd, which reads characters such
// as & as its own syntax, so pass only URLs this program built. Tests set their
// own Opener, so none of them opens a real browser.
func OpenURL(url string) error {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		// The empty "" is the window title start expects first, so that it does
		// not take the URL for one.
		cmd = exec.Command("cmd", "/c", "start", "", url)
	case "darwin":
		cmd = exec.Command("open", url)
	default:
		cmd = exec.Command("xdg-open", url)
	}
	if err := cmd.Start(); err != nil {
		return fmt.Errorf("opening browser: %w", err)
	}
	go func() { _ = cmd.Wait() }() // detach; the browser outlives us
	return nil
}
