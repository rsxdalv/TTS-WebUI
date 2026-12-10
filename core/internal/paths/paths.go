// Package paths resolves the TTS WebUI install root and well-known sub-paths.
package paths

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

// userDirName is the install folder of a winget install, under %LOCALAPPDATA%.
const userDirName = "TTS-WebUI"

// Root is a TTS WebUI install root directory. It may be empty: the launcher
// downloads installer_scripts/ into it.
type Root struct {
	dir string
}

// New returns a Root for dir (made absolute).
func New(dir string) (Root, error) {
	abs, err := filepath.Abs(dir)
	if err != nil {
		return Root{}, fmt.Errorf("resolving root %q: %w", dir, err)
	}
	return Root{dir: abs}, nil
}

// AppDataDir is %LOCALAPPDATA%\TTS-WebUI, where winget and MSI installs live,
// or "" when LOCALAPPDATA is not set.
func AppDataDir() string {
	base := os.Getenv("LOCALAPPDATA")
	if base == "" {
		return ""
	}
	return filepath.Join(base, userDirName)
}

// Default returns the Root for a launch without --root: the folder holding the
// running binary, which is how the installer zip is used. A binary installed with
// winget is in folders winget manages, so it gets %LOCALAPPDATA%\TTS-WebUI.
//
// unused lists folders holding an install that this default passes over, as long
// as the default folder has none: the binary's folder (where tts-webui 3.0.0 put a
// winget install) and TTS-WebUI in the home folder (what the install instructions
// had winget users pass as --root).
func Default() (root Root, unused []string, err error) {
	exe, err := os.Executable()
	if err != nil {
		return Root{}, nil, fmt.Errorf("finding binary path: %w", err)
	}
	home, _ := os.UserHomeDir()
	return defaultFor(exe, os.Getenv("LOCALAPPDATA"), home)
}

func defaultFor(exe, localAppData, home string) (Root, []string, error) {
	beside := filepath.Dir(exe)
	if !InWinget(exe) {
		root, err := New(beside)
		return root, nil, err
	}
	if localAppData == "" {
		return Root{}, nil, errors.New("LOCALAPPDATA is not set: pass --root to say where to install")
	}
	root, err := New(filepath.Join(localAppData, userDirName))
	if err != nil || hasInstall(root.Dir()) {
		return root, nil, err
	}
	others := []string{beside}
	if home != "" {
		others = append(others, filepath.Join(home, userDirName))
	}
	var unused []string
	for _, dir := range others {
		if hasInstall(dir) {
			unused = append(unused, dir)
		}
	}
	return root, unused, nil
}

// InWinget reports whether winget installed the program at exe: it, or the file
// it links to, is under a WinGet\Links or WinGet\Packages folder (in
// %LOCALAPPDATA%\Microsoft for a user, in Program Files for the whole machine).
// os.Executable gives the link's path when the program is started through one.
func InWinget(exe string) bool {
	names := []string{exe}
	if target, err := filepath.EvalSymlinks(exe); err == nil {
		names = append(names, target)
	}
	for _, name := range names {
		p := strings.ToLower(filepath.ToSlash(name))
		if strings.Contains(p, "/winget/links/") || strings.Contains(p, "/winget/packages/") {
			return true
		}
	}
	return false
}

// hasInstall reports whether the app has been downloaded into dir.
func hasInstall(dir string) bool {
	st, err := os.Stat(filepath.Join(dir, "installer_scripts"))
	return err == nil && st.IsDir()
}

// Dir returns the absolute root directory path.
func (r Root) Dir() string { return r.dir }

// InstallerScripts returns the path to installer_scripts/.
func (r Root) InstallerScripts() string { return filepath.Join(r.dir, "installer_scripts") }

// MarkerFile returns the path to a named marker file under installer_scripts/
// (".gpu", ".preflight_ok", ".git_version").
func (r Root) MarkerFile(name string) string {
	return filepath.Join(r.dir, "installer_scripts", name)
}
