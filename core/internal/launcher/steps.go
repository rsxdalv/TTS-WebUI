package launcher

import (
	"os"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
)

// downloadDone returns true when installer_scripts/ directory exists.
func downloadDone(root paths.Root) bool {
	info, err := os.Stat(root.InstallerScripts())
	return err == nil && info.IsDir()
}

// preflightDone returns true when .preflight_ok marker exists.
func preflightDone(root paths.Root) bool {
	_, err := os.Stat(root.MarkerFile(".preflight_ok"))
	return err == nil
}

// legacy reports whether this launcher's folder holds an old micromamba install.
func (l *Launcher) legacy() bool { return legacyInstall(l.root, l.systemPython) }

// legacyMarkers are the files only the micromamba install writes.
var legacyMarkers = []string{".gpu", ".git_version", ".python_version", ".pip_packages"}

// legacyInstall reports whether the folder holds an old micromamba install: the
// installer_files directory, or a marker the old install step wrote. The app does
// not use that env any more; the launcher offers to move it aside (migrate.go).
// --system-python never has them.
func legacyInstall(root paths.Root, systemPython bool) bool {
	if systemPython {
		return false
	}
	if st, err := os.Stat(root.InstallerFiles()); err == nil && st.IsDir() {
		return true
	}
	for _, m := range legacyMarkers {
		if _, err := os.Stat(root.MarkerFile(m)); err == nil {
			return true
		}
	}
	return false
}
