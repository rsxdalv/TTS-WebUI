// Package espeak is eSpeak NG as one shared part of the app, in platforms/espeak: the library
// some speech models use to turn text into phonemes. It is not a platform of its own (nothing
// generates with it). A runtime that needs it opts in with two calls: Ensure when it installs
// something that needs eSpeak, and Env when it starts its program. Today only audio.cpp does.
// (ONNX models carry their own espeak-ng-data, and Python engines get theirs from pip.)
//
// Only Windows x64 has a pinned build. Elsewhere Ensure does nothing and Env is nil, so the
// system's eSpeak is used.
//
// eSpeak NG is GPL-3.0-or-later: the DLL is a separate file a program loads, not linked into
// anything here, but whoever redistributes the folder has the GPL's source obligations.
package espeak

import (
	"archive/zip"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform"
)

const (
	// Name is the folder under platforms/.
	Name = "espeak"
	// Version is that of espeakng-loader, the wheel on PyPI the library and data come from. A
	// wheel is a zip: it is unpacked here, and no Python is involved.
	Version = "0.2.4"
	// License is what a model's license line says about it.
	License = "eSpeak NG GPL-3.0-or-later (phonemizer)"
)

const (
	library   = "espeak-ng.dll"
	stateFile = "platform.json" // written last: no file, not installed
)

// Archive is the pinned download.
type Archive struct {
	URL    string
	SHA256 string
	Size   int64
}

var pins = map[string]Archive{
	"windows/amd64": {
		URL:    "https://files.pythonhosted.org/packages/9d/ed/a3d872fbad4f3a3f3db0e8c31768ab14e77cd77306de16b8b20b1e1df7ea/espeakng_loader-0.2.4-py3-none-win_amd64.whl",
		SHA256: "41f1e08ac9deda2efd1ea9de0b81dab9f5ae3c4b24284f76533d0a7b1dd7abd7",
		Size:   9437292,
	},
}

// take is what is kept of the wheel: {member, destination}; a member ending in "/" is a folder.
var take = [][2]string{
	{"espeakng_loader/" + library, library},
	{"espeakng_loader/espeak-ng-data/", "espeak-ng-data/"},
}

// Download is the caller's checked download: url into dest, kept only when its sha256 is
// wantSHA. Each platform has one.
type Download func(ctx context.Context, client *http.Client, url, wantSHA, dest string, progress func(done, total int64)) error

// Component is eSpeak of one install folder.
type Component struct {
	Root     paths.Root
	Client   *http.Client
	Download Download // needed by Ensure only
	// GOOS and GOARCH default to the running machine.
	GOOS, GOARCH string
	// Archive replaces the pin, on any machine (tests serve a fake one).
	Archive *Archive
}

// Pin is the download for this machine; false where there is none.
func (c Component) Pin() (Archive, bool) {
	if c.Archive != nil {
		return *c.Archive, true
	}
	goos, goarch := c.GOOS, c.GOARCH
	if goos == "" {
		goos = runtime.GOOS
	}
	if goarch == "" {
		goarch = runtime.GOARCH
	}
	a, ok := pins[goos+"/"+goarch]
	return a, ok
}

// Dir is platforms/espeak.
func (c Component) Dir() string { return filepath.Join(c.Root.Dir(), "platforms", Name) }

// Installed reports whether the shared copy is complete.
func (c Component) Installed() bool {
	for _, f := range []string{stateFile, library} {
		if _, err := os.Stat(filepath.Join(c.Dir(), f)); err != nil {
			return false
		}
	}
	return true
}

// installing keeps two installs that both need eSpeak from writing the folder at once.
var installing sync.Mutex

// Ensure installs the shared copy unless it is there already. Where there is no pinned build it
// does nothing.
func (c Component) Ensure(ctx context.Context, emit platform.Emit) error {
	a, ok := c.Pin()
	if !ok {
		return nil
	}
	installing.Lock()
	defer installing.Unlock()
	if c.Installed() {
		emit("eSpeak NG: already there")
		return nil
	}
	dir := c.Dir()
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	_ = os.Remove(filepath.Join(dir, stateFile))
	zipPath := filepath.Join(dir, "download.zip")
	defer os.Remove(zipPath)
	emit(fmt.Sprintf("Downloading eSpeak NG (%d MB, shared by the app)", a.Size>>20))
	if err := c.Download(ctx, c.Client, a.URL, a.SHA256, zipPath, nil); err != nil {
		return err
	}
	emit("Checksum matches " + a.SHA256)
	if err := extractTake(zipPath, dir, take); err != nil {
		return fmt.Errorf("eSpeak NG: %w", err)
	}
	b, _ := json.MarshalIndent(map[string]string{"name": Name, "version": Version, "sha256": a.SHA256,
		"installed_at": time.Now().UTC().Format(time.RFC3339)}, "", "  ")
	return os.WriteFile(filepath.Join(dir, stateFile), b, 0o644)
}

// Env is what a program that loads eSpeak needs in its environment; nil when the shared copy is
// not installed.
func (c Component) Env() []string {
	if !c.Installed() {
		return nil
	}
	return EnvFor(c.Dir())
}

// EnvFor is the environment for a folder holding the library and espeak-ng-data: the folder
// first on PATH (the DLL is found by name) and as ESPEAK_DATA_PATH.
func EnvFor(dir string) []string {
	return []string{"ESPEAK_DATA_PATH=" + dir, "PATH=" + dir + string(os.PathListSeparator) + os.Getenv("PATH")}
}

// extractTake unpacks the members of a zip that take names, into dir. A take that matches
// nothing is an error (a wheel that changed its layout must not install half of what was
// asked). A member that would land outside dir, or a link, is an error.
func extractTake(archive, dir string, take [][2]string) error {
	zr, err := zip.OpenReader(archive)
	if err != nil {
		return err
	}
	defer zr.Close()
	root, err := filepath.Abs(dir)
	if err != nil {
		return err
	}
	matched := make([]int, len(take))
	for _, f := range zr.File {
		name := strings.ReplaceAll(f.Name, "\\", "/")
		for i, t := range take {
			var rel string
			switch {
			case strings.HasSuffix(t[0], "/") && strings.HasPrefix(name, t[0]):
				rel = t[1] + strings.TrimPrefix(name, t[0])
			case name == t[0]:
				rel = t[1]
			default:
				continue
			}
			if f.FileInfo().IsDir() || strings.HasSuffix(name, "/") {
				break
			}
			for _, part := range strings.Split(rel, "/") {
				if part == ".." {
					return fmt.Errorf("%q has a .. in it", f.Name)
				}
			}
			if f.Mode()&os.ModeSymlink != 0 {
				return fmt.Errorf("%q is a link", f.Name)
			}
			target := filepath.Join(root, filepath.FromSlash(rel))
			if !strings.HasPrefix(target, root+string(filepath.Separator)) {
				return fmt.Errorf("%q would be written outside the eSpeak folder", f.Name)
			}
			if err := writeMember(f, target); err != nil {
				return err
			}
			matched[i]++
			break
		}
	}
	for i, n := range matched {
		if n == 0 {
			return fmt.Errorf("the archive has no %q", take[i][0])
		}
	}
	return nil
}

func writeMember(f *zip.File, target string) error {
	if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
		return err
	}
	rc, err := f.Open()
	if err != nil {
		return err
	}
	defer rc.Close()
	out, err := os.OpenFile(target, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o755)
	if err != nil {
		return err
	}
	_, err = io.Copy(out, rc)
	if cerr := out.Close(); err == nil {
		err = cerr
	}
	return err
}
