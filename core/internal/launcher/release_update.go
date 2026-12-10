package launcher

// Updating a release binary: download the new binary for this system, check its
// SHA256 and leave it as <name>.new, which the next start swaps in
// (SwapPendingBinary) and which then unpacks its own files. The release workflow
// publishes tts-webui-latest.json to say which release is newest. A binary winget
// installed is not replaced: winget updates it.

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/version"
)

const canonicalReleaseURL = "https://github.com/rsxdalv/TTS-WebUI/releases/download/v0.0.0/tts-webui-latest.json"

const wingetUpgrade = "winget upgrade TTS-WebUI.Ignition"

// releaseInfo is tts-webui-latest.json. Assets is keyed by <os>-<arch>.
type releaseInfo struct {
	Version string `json:"version"`
	Assets  map[string]struct {
		URL    string `json:"url"`
		SHA256 string `json:"sha256"`
	} `json:"assets"`
}

// releaseInfoURL is TTS_UPDATE_URL (a mirror, a test server) or the published file.
func releaseInfoURL() string {
	if u := os.Getenv("TTS_UPDATE_URL"); u != "" {
		return u
	}
	return canonicalReleaseURL
}

func fetchRelease(ctx context.Context) (releaseInfo, error) {
	u := releaseInfoURL()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return releaseInfo{}, err
	}
	resp, err := updateHTTP.Do(req)
	if err != nil {
		return releaseInfo{}, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return releaseInfo{}, fmt.Errorf("%s answered HTTP %d", u, resp.StatusCode)
	}
	var r releaseInfo
	if err := json.NewDecoder(resp.Body).Decode(&r); err != nil || r.Version == "" {
		return releaseInfo{}, fmt.Errorf("%s is not a release description", u)
	}
	return r, nil
}

// parseVersion reads major.minor.patch; anything after a "-" is ignored.
func parseVersion(v string) (n [3]int, ok bool) {
	v, _, _ = strings.Cut(v, "-")
	parts := strings.Split(v, ".")
	if len(parts) != 3 {
		return n, false
	}
	for i, p := range parts {
		x, err := strconv.Atoi(p)
		if err != nil {
			return n, false
		}
		n[i] = x
	}
	return n, true
}

// newerVersion reports whether a is a later release than b.
func newerVersion(a, b string) bool {
	x, okA := parseVersion(a)
	y, okB := parseVersion(b)
	if !okA || !okB {
		return false
	}
	for i := range x {
		if x[i] != y[i] {
			return x[i] > y[i]
		}
	}
	return false
}

// releaseUpdateState is the update step of a release binary.
func releaseUpdateState(ctx context.Context) updateState {
	latest, err := fetchRelease(ctx)
	if err != nil {
		return updateState{Done: true, Detail: "Could not check for an update: " + err.Error()}
	}
	if !newerVersion(latest.Version, version.Version) {
		return updateState{Done: true}
	}
	detail := fmt.Sprintf("An update is available: %s (this is %s).", latest.Version, version.Version)
	if wingetManaged() {
		detail += " To update, run: " + wingetUpgrade
	}
	return updateState{Done: false, Detail: detail}
}

// runReleaseUpdate downloads the newest binary beside the running one.
func (l *Launcher) runReleaseUpdate(ctx context.Context, lg *Log) error {
	latest, err := fetchRelease(ctx)
	if err != nil {
		return fmt.Errorf("could not check for an update: %w", err)
	}
	if !newerVersion(latest.Version, version.Version) {
		lg.AddLine("Already up to date (" + version.Version + ").")
		return nil
	}
	if wingetManaged() {
		lg.AddLine("This program was installed with winget, which updates it. Close it and run: " + wingetUpgrade)
		return nil
	}
	asset, ok := latest.Assets[runtime.GOOS+"-"+runtime.GOARCH]
	if !ok || asset.URL == "" || asset.SHA256 == "" {
		return fmt.Errorf("release %s has no download for %s-%s", latest.Version, runtime.GOOS, runtime.GOARCH)
	}
	exe := runningExe()
	if exe == "" {
		return fmt.Errorf("cannot find the running program, so it cannot be replaced")
	}
	lg.AddLine(fmt.Sprintf("Updating %s to %s: downloading %s", version.Version, latest.Version, asset.URL))
	if err := downloadBinary(ctx, asset.URL, asset.SHA256, exe+pendingSuffix, lg); err != nil {
		return err
	}
	lg.AddLine("The new program was saved as " + filepath.Base(exe) + pendingSuffix + "; it replaces the running one on restart.")
	l.restartNeeded.Store(true)
	lg.AddLine("Update complete. Restart to use it.")
	return nil
}

// downloadBinary saves url as target, only if its SHA256 is sum: a half or
// altered download is never left where the next start would run it.
func downloadBinary(ctx context.Context, url, sum, target string, lg *Log) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return err
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return fmt.Errorf("downloading the update: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("download: HTTP %d", resp.StatusCode)
	}
	part := target + ".part"
	f, err := os.OpenFile(part, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o755)
	if err != nil {
		return err
	}
	defer os.Remove(part) // no-op once renamed
	h := sha256.New()
	_, err = copyWithProgress(ctx, f, io.TeeReader(resp.Body, h), resp.ContentLength, lg)
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		return fmt.Errorf("writing the update: %w", err)
	}
	if got := hex.EncodeToString(h.Sum(nil)); !strings.EqualFold(got, sum) {
		return fmt.Errorf("the download does not match the release's SHA256 (got %s), so it was thrown away", got)
	}
	return os.Rename(part, target)
}
