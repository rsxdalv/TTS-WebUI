package launcher

// Updating an install that came from the archive (D32): the installer zip CI
// publishes (.github/workflows/update-full-repo-zip.yaml) holds what an install
// runs: the launchers, frontend/out and the files read from the install folder,
// not .git or the sources. archive.json at its root says which commit it was
// built from. CI publishes the same file next to the zip as
// tts-webui-installer.json, so a check is one small request and needs no git.
// Updating downloads the zip and extracts it over the install; the running
// launcher binary is written as <name>.new and swapped in on the next start
// (Windows cannot overwrite a running exe). A launcher installed with winget is
// left alone: winget updates it.

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
)

// archiveMarker is the file at the archive's root that names its commit.
const archiveMarker = "archive.json"

// archiveInfo is archive.json.
type archiveInfo struct {
	Commit string `json:"commit"`
	Built  string `json:"built,omitempty"`
}

func readArchiveInfo(root paths.Root) (archiveInfo, bool) {
	b, err := os.ReadFile(filepath.Join(root.Dir(), archiveMarker))
	if err != nil {
		return archiveInfo{}, false
	}
	var a archiveInfo
	if json.Unmarshal(b, &a) != nil || a.Commit == "" {
		return archiveInfo{}, false
	}
	return a, true
}

// archiveURL is where the archive comes from: TTS_ARCHIVE_URL (a mirror, a test
// server) or the release asset. The .json URL follows from it (archiveInfoURL).
func archiveURL() string {
	if u := os.Getenv("TTS_ARCHIVE_URL"); u != "" {
		return u
	}
	return canonicalDownloadURL
}

// archiveInfoURL is the small file published beside the zip.
func archiveInfoURL(zipURL string) string { return strings.TrimSuffix(zipURL, ".zip") + ".json" }

var updateHTTP = &http.Client{Timeout: 8 * time.Second}

func fetchLatest(ctx context.Context, zipURL string) (archiveInfo, error) {
	u := archiveInfoURL(zipURL)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return archiveInfo{}, err
	}
	resp, err := updateHTTP.Do(req)
	if err != nil {
		return archiveInfo{}, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return archiveInfo{}, fmt.Errorf("%s answered HTTP %d", u, resp.StatusCode)
	}
	var a archiveInfo
	if err := json.NewDecoder(resp.Body).Decode(&a); err != nil || a.Commit == "" {
		return archiveInfo{}, fmt.Errorf("%s is not an archive description", u)
	}
	return a, nil
}

// updateState is what the update step shows. Detail is set whenever the answer
// is not a plain "up to date": an update is waiting, or it could not be checked.
type updateState struct {
	Done   bool
	Detail string
}

func short(c string) string {
	if len(c) > 8 {
		return c[:8]
	}
	return c
}

// archiveUpdateState compares the install's archive.json with the published one.
// An install that cannot be checked is never reported as up to date: a git clone
// is told to use git pull, a folder with neither archive.json nor .git that its
// version is unknown, and a failed request gives its error. archive.json is
// looked for first, because an archive install has .git too.
func archiveUpdateState(ctx context.Context, root paths.Root) updateState {
	local, ok := readArchiveInfo(root)
	if !ok {
		if _, err := os.Stat(filepath.Join(root.Dir(), ".git")); err == nil {
			return updateState{Done: true, Detail: "This folder is a git clone, not an archive install: update it with git pull."}
		}
		return updateState{Done: true, Detail: "This folder has no " + archiveMarker + ", so its version is unknown and it cannot be updated from here: download the installer zip again."}
	}
	latest, err := fetchLatest(ctx, archiveURL())
	if err != nil {
		return updateState{Done: true, Detail: "Could not check for an update: " + err.Error()}
	}
	if latest.Commit == local.Commit {
		return updateState{Done: true}
	}
	return updateState{Done: false, Detail: fmt.Sprintf("An update is available: %s (this install is %s).", short(latest.Commit), short(local.Commit))}
}

// updateStatus answers the update step at once, never waiting for the network
// (git fetch, the archive description). The answer is kept for a minute; an
// older one is returned while a fresh check runs in the background. checking is
// true while there is no answer yet: the step then reports "up to date" and the
// page asks again.
func (l *Launcher) updateStatus() (st updateState, checking bool) {
	l.updMu.Lock()
	defer l.updMu.Unlock()
	fresh := !l.updAt.IsZero() && time.Since(l.updAt) < time.Minute
	if !fresh && !l.updBusy {
		l.updBusy = true
		go l.refreshUpdate()
	}
	if l.updAt.IsZero() {
		return updateState{Done: true}, true
	}
	return l.updState, false
}

// refreshUpdate runs the check and stores its answer.
func (l *Launcher) refreshUpdate() {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	var st updateState
	if l.opts.bundle != nil {
		st = releaseUpdateState(ctx)
	} else {
		st = archiveUpdateState(ctx, l.root)
	}
	l.updMu.Lock()
	l.updState, l.updAt, l.updBusy = st, time.Now(), false
	l.updMu.Unlock()
}

func (l *Launcher) forgetUpdate() {
	l.updMu.Lock()
	l.updAt = time.Time{}
	l.updMu.Unlock()
}

// updateRunning reports whether the archive update goroutine has not finished.
func (l *Launcher) updateRunning() bool {
	lg := l.getLog("update")
	if lg == nil {
		return false
	}
	select {
	case <-lg.Done():
		return false
	default:
		return true
	}
}

// runArchiveUpdate downloads the archive and extracts it over the install.
//
// Not verified on a real install: the update on Linux and macOS (unit tests
// only), and an update with the app running.
func (l *Launcher) runArchiveUpdate(ctx context.Context, lg *Log) error {
	local, ok := readArchiveInfo(l.root)
	if !ok {
		return fmt.Errorf("this folder has no %s: it is not an archive install, so there is nothing to compare; download the installer zip again", archiveMarker)
	}
	zipURL := archiveURL()
	latest, err := fetchLatest(ctx, zipURL)
	if err != nil {
		return fmt.Errorf("could not check for an update: %w", err)
	}
	if latest.Commit == local.Commit {
		lg.AddLine("Already up to date (" + short(local.Commit) + ").")
		return nil
	}
	lg.AddLine(fmt.Sprintf("Updating %s to %s", short(local.Commit), short(latest.Commit)))
	if err := downloadAndExtract(ctx, zipURL, l.root.Dir(), lg); err != nil {
		return err
	}
	if wingetManaged() {
		lg.AddLine("The launcher program was installed with winget, so this update does not change it. To update it: winget upgrade TTS-WebUI.Ignition")
	} else if exe := runningExe(); exe != "" {
		if _, err := os.Stat(exe + pendingSuffix); err == nil {
			lg.AddLine("The new launcher program was saved as " + filepath.Base(exe) + pendingSuffix + "; it replaces the running one the next time the launcher starts.")
		}
	}
	l.restartNeeded.Store(true)
	lg.AddLine("Update complete. Restart to use it.")
	return nil
}

// startArchiveUpdate runs the update in the background and answers at once.
func (l *Launcher) startArchiveUpdate(w http.ResponseWriter) {
	lg := newLog()
	l.setLog("update", lg)
	l.forgetUpdate()
	go func() {
		defer lg.Close()
		run := l.runArchiveUpdate
		if l.opts.bundle != nil {
			run = l.runReleaseUpdate
		}
		if err := run(context.Background(), lg); err != nil {
			lg.AddLine("ERROR: " + err.Error())
			lg.SetExit(1)
		}
		l.forgetUpdate()
	}()
	w.Header().Set("Content-Type", "application/json")
	_, _ = w.Write([]byte(`{"started":true}`))
}
