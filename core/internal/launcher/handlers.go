package launcher

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"

	"github.com/rsxdalv/TTS-WebUI/core/internal/preflight"
)

// --- download ---

type downloadRequest struct {
	URL string `json:"url"`
}

// handleDownload starts an async download+extract and returns immediately.
func (l *Launcher) handleDownload() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		l.stepMu.Lock()
		defer l.stepMu.Unlock()
		if l.refuseWhileBusy(w, "download") {
			return
		}
		var req downloadRequest
		if r.Body != nil {
			_ = json.NewDecoder(r.Body).Decode(&req)
		}
		url := req.URL
		// A release binary has the files already, so it writes its own out again
		// rather than fetching the zip, whose launcher is another build.
		fromBundle := url == "" && l.opts.bundle != nil
		if url == "" {
			url = archiveURL()
		}

		lg := newLog()
		l.setLog("download", lg)

		// Extract into the install root itself (downloadDone checks it).
		destDir := l.root.Dir()

		go func() {
			var err error
			if fromBundle {
				err = l.extractBundle(context.Background(), lg)
			} else {
				err = downloadAndExtract(context.Background(), url, destDir, lg)
			}
			if err != nil {
				lg.AddLine(fmt.Sprintf("ERROR: %v", err))
				lg.SetExit(1)
			} else {
				lg.AddLine("done")
			}
			lg.Close()
		}()

		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"started":true}`))
	})
}

// --- preflight ---

type preflightResponse struct {
	Checks []preflight.Check `json:"checks"`
	OK     bool              `json:"ok"`
}

// handlePreflight runs all preflight checks synchronously and writes the marker.
func (l *Launcher) handlePreflight() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		l.stepMu.Lock()
		defer l.stepMu.Unlock()
		if l.refuseWhileBusy(w, "preflight") {
			return
		}
		checks, err := preflight.Run(r.Context(), l.root, nil)
		if err != nil {
			http.Error(w, fmt.Sprintf("preflight error: %v", err), http.StatusInternalServerError)
			return
		}
		ok := preflight.AllPassed(checks)
		if ok {
			if err := preflight.WriteMarker(l.root); err != nil {
				http.Error(w, fmt.Sprintf("writing marker: %v", err), http.StatusInternalServerError)
				return
			}
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(preflightResponse{Checks: checks, OK: ok})
	})
}

// handlePreflightFixLongPaths returns guidance for enabling NTFS long paths.
// Actual registry elevation requires running as Administrator; we explain rather than attempt.
func (l *Launcher) handlePreflightFixLongPaths() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"ok":false,"message":"Run as Administrator to enable long paths, or enable it manually via Group Policy (Computer Configuration \u2192 Administrative Templates \u2192 System \u2192 Filesystem \u2192 Enable Win32 long paths)."}`))
	})
}

// handlePreflightFixMSVC returns a download link for Visual Studio Build Tools.
func (l *Launcher) handlePreflightFixMSVC() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"ok":false,"message":"Install Visual Studio Build Tools from https://visualstudio.microsoft.com/visual-cpp-build-tools/ and select the C++ build tools workload."}`))
	})
}

// --- update ---

// handleUpdate serves POST /api/steps/update: it updates the install from the
// published archive. The files the app runs from are about to change, so it
// stops the app first, before knowing whether there is anything new, then works
// in the background. After a change the page offers a restart
// (POST /api/launcher/restart).
func (l *Launcher) handleUpdate() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		l.stepMu.Lock()
		defer l.stepMu.Unlock()
		if l.refuseWhileBusy(w, "update") {
			return
		}
		if l.appRunning() {
			l.sup.Stop()
		}
		l.startArchiveUpdate(w)
	})
}
