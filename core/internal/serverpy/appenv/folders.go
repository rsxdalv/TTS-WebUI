package appenv

import (
	"os"
	"path/filepath"
)

// EnsureFolders creates outputs and favorites under root if missing. Anything
// that already exists at either path, even a file, is left alone, as the
// removed server.py did.
func EnsureFolders(root string) error {
	for _, d := range []string{"outputs", "favorites"} {
		p := filepath.Join(root, d)
		if _, err := os.Stat(p); err == nil {
			continue
		}
		if err := os.MkdirAll(p, 0o755); err != nil {
			return err
		}
	}
	return nil
}
