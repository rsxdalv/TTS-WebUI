//go:build !windows

package userfolders

import (
	"os"
	"path/filepath"
)

// Only winget installs link their folders today; these keep the package
// building and testable elsewhere.
func musicDir() (string, error) {
	home, err := os.UserHomeDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(home, "Music"), nil
}

func makeLink(link, target string) error { return os.Symlink(target, link) }
