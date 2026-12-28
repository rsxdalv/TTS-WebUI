package share

import (
	"crypto/sha256"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"runtime"
	"strings"
)

// The app never creates qurl's state folder: qurl makes it, with the
// permissions it requires, and refuses one it finds with any others.

// stateDirFor is where the install in root keeps qurl's device identity.
//
// On Windows qurl wants the folder owned by this user with its own, not
// inherited, access list, and no parent up to the drive root that lets others
// delete it or change its permissions. Install folders often fail that (and
// %LOCALAPPDATA% does on some machines), so it goes directly in the user's
// profile, named for the install. Elsewhere it stays in the install.
func stateDirFor(goos, root string, home func() (string, error)) (string, error) {
	root, err := filepath.Abs(root)
	if err != nil {
		return "", err
	}
	if goos != "windows" {
		return filepath.Join(root, "data", "qurl"), nil
	}
	dir, err := home()
	if err != nil {
		return "", fmt.Errorf("finding your user folder for qurl's state: %w", err)
	}
	// Windows paths ignore case, so the name does too.
	sum := sha256.Sum256([]byte(strings.ToLower(root)))
	return filepath.Join(dir, fmt.Sprintf(".tts-webui-qurl-%x", sum[:6])), nil
}

// prepareStateDir returns the install's state folder, creating nothing in it.
func prepareStateDir(root string) (string, error) {
	dir, err := stateDirFor(runtime.GOOS, root, os.UserHomeDir)
	if err != nil {
		return "", err
	}
	old, err := filepath.Abs(filepath.Join(root, "data", "qurl"))
	if err != nil {
		return "", err
	}
	if dir != old {
		retireStateDir(old)
	}
	return dir, nil
}

// retireStateDir deals with the data/qurl an earlier build made on Windows.
// An empty one is removed. One with files holds an identity with a private key:
// it is left alone, and qurl gets a new identity in the new place.
func retireStateDir(old string) {
	st, err := os.Lstat(old)
	if err != nil || !st.IsDir() {
		return
	}
	// Remove fails on a folder that is not empty.
	if os.Remove(old) != nil {
		slog.Info("sharing no longer uses this qurl folder; delete it if you do not need it", "folder", old)
	}
}
