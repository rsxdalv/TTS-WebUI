package share

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"runtime"
	"strings"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/uv"
)

// The qurl release the app downloads when the person has none. The hashes are
// from that release's checksums.txt, whose cosign signature (identity:
// layervai/qurl-integrations, release-please.yml on main) was verified when they
// were copied here. To move to a newer release, verify it the same way and
// replace the version and the hashes together.
const Version = "4.12.0"

const releaseURL = "https://github.com/layervai/qurl-integrations/releases/download/v" + Version + "/"

type asset struct{ file, sha256 string }

var assets = map[string]asset{
	"darwin/amd64":  {"qurl_4.12.0_darwin_amd64.tar.gz", "60ee4138552552003eb4e900426eb2c30d2f646dea21522fbb13039747124a4d"},
	"darwin/arm64":  {"qurl_4.12.0_darwin_arm64.tar.gz", "f724afd7c97987709bf0386ca1603eb55f1ad25b70973e78990024411bb5fe16"},
	"linux/amd64":   {"qurl_4.12.0_linux_amd64.tar.gz", "402789378fd9623f5d575526bb783d9160b5374fa780a130a4de6305667b9508"},
	"linux/arm64":   {"qurl_4.12.0_linux_arm64.tar.gz", "0f58ef2761c9266b86b32db6b950a36634dcc99379651ddf26c026d8f897d69f"},
	"windows/amd64": {"qurl_4.12.0_windows_amd64.zip", "70e16c7e256396b4224ac2d61d0bee1596114643754cc97adbdb9325c0c8b63b"},
	"windows/arm64": {"qurl_4.12.0_windows_arm64.zip", "dfe6cb81b31543267f2b7a83eeb71784e3b75bbda585f99563d4825855786d65"},
}

var errNoRelease = errors.New("there is no qurl release for this system; install qurl yourself (https://layerv.ai/cli/)")

func binaryName() string {
	if runtime.GOOS == "windows" {
		return "qurl.exe"
	}
	return "qurl"
}

// managedPath is where the app's own copy of qurl goes.
func managedPath(root string) (string, error) {
	return filepath.Abs(filepath.Join(root, "data", "qurl-bin", Version, binaryName()))
}

// locate finds qurl: the person's own, else the copy the app downloaded.
func (m *Manager) locate() (string, error) {
	if p, err := m.Find(); err == nil {
		return p, nil
	}
	m.mu.Lock()
	root := m.root
	m.mu.Unlock()
	if root == "" {
		return "", ErrNotInstalled
	}
	p, err := managedPath(root)
	if err != nil {
		return "", ErrNotInstalled
	}
	if st, err := os.Stat(p); err != nil || !st.Mode().IsRegular() {
		return "", ErrNotInstalled
	}
	return p, nil
}

// Install downloads the pinned qurl release, unless there is a qurl already.
// Call it only after the person has agreed to it.
func (m *Manager) Install(ctx context.Context) error {
	m.installing.Lock()
	defer m.installing.Unlock()
	if _, err := m.locate(); err == nil {
		return nil
	}
	m.mu.Lock()
	root := m.root
	m.mu.Unlock()
	if root == "" {
		return ErrUnavailable
	}
	a, ok := m.Assets[runtime.GOOS+"/"+runtime.GOARCH]
	if !ok {
		return errNoRelease
	}
	dest, err := managedPath(root)
	if err != nil {
		return err
	}
	dir := filepath.Dir(dest)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return fmt.Errorf("making the folder for qurl: %w", err)
	}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Minute)
	defer cancel()
	archive := filepath.Join(dir, path.Base(a.file))
	defer os.Remove(archive)
	if err := uv.Fetch(ctx, http.DefaultClient, strings.TrimSuffix(m.BaseURL, "/")+"/"+a.file, a.sha256, archive); err != nil {
		return fmt.Errorf("downloading qurl: %w", err)
	}
	// Extracted beside its place and renamed, so a half-written file is never run.
	part := dest + ".new"
	defer os.Remove(part)
	if err := uv.Extract(archive, binaryName(), part); err != nil {
		return fmt.Errorf("unpacking qurl: %w", err)
	}
	return os.Rename(part, dest)
}
