package launcher

import (
	"os"
	"os/exec"
	"path/filepath"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
)

// pendingSuffix names the new launcher binary an update leaves next to the
// running one.
const pendingSuffix = ".new"

// runningExe is the running launcher binary (tests replace it).
var runningExe = func() string {
	exe, err := os.Executable()
	if err != nil {
		return ""
	}
	if r, err := filepath.EvalSymlinks(exe); err == nil {
		exe = r
	}
	return exe
}

// wingetManaged reports whether winget installed the running binary (tests
// replace it). An update never replaces such a binary: winget records its hash,
// and `winget upgrade` is how it is updated. It asks os.Executable, not
// runningExe, because the link may be the only path that says winget.
var wingetManaged = func() bool {
	exe, err := os.Executable()
	return err == nil && paths.InWinget(exe)
}

func sameFile(a, b string) bool {
	if a == "" || b == "" {
		return false
	}
	if filepath.Clean(a) == filepath.Clean(b) {
		return true
	}
	ia, ea := os.Stat(a)
	ib, eb := os.Stat(b)
	return ea == nil && eb == nil && os.SameFile(ia, ib)
}

// SwapPendingBinary puts a launcher binary an update left (<exe>.new) in place of
// the running one and runs it with the same arguments. It returns handled true and
// the new program's exit code when it did; the caller then exits with that code.
// A swap that fails is returned as an error and nothing is replaced, so the old
// launcher keeps running and says why. The command calls this when it starts and
// on a restart from the page, and reports the error on stderr. A binary winget
// installed is left as it is.
//
// Not verified: the swap under a supervisor script, and killing only the old
// parent process after the swap on Windows.
func SwapPendingBinary(args []string) (handled bool, code int, err error) {
	exe := runningExe()
	if exe == "" || wingetManaged() {
		return false, 0, nil
	}
	_ = os.Remove(exe + ".old") // left by the previous swap
	pending := exe + pendingSuffix
	if st, e := os.Stat(pending); e != nil || !st.Mode().IsRegular() {
		return false, 0, nil
	}
	// A running exe can be renamed on Windows, not overwritten.
	if err := os.Rename(exe, exe+".old"); err != nil {
		return false, 0, err
	}
	if err := os.Rename(pending, exe); err != nil {
		_ = os.Rename(exe+".old", exe) // keep the old launcher
		return false, 0, err
	}
	cmd := exec.Command(exe, args...)
	cmd.Stdin, cmd.Stdout, cmd.Stderr = os.Stdin, os.Stdout, os.Stderr
	if err := cmd.Run(); err != nil {
		if ee, ok := err.(*exec.ExitError); ok {
			return true, ee.ExitCode(), nil
		}
		return true, 1, err
	}
	return true, 0, nil
}

// extractTarget gives the path a zip entry is written to: the running launcher
// binary is written beside itself with pendingSuffix, or not at all ("") when
// winget installed it.
func extractTarget(target string) string {
	if !sameFile(target, runningExe()) {
		return target
	}
	if wingetManaged() {
		return ""
	}
	return target + pendingSuffix
}
