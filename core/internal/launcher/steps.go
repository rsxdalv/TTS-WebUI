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
