package launcher

import "net/http"

// runningStep returns the install step that is running, or "". The install
// steps (download and update) change the install, so only one of them runs at a
// time (R2-3).
func (l *Launcher) runningStep() string {
	if l.downloadRunning() {
		return "download"
	}
	if l.updateRunning() {
		return "update"
	}
	return ""
}

// downloadRunning reports whether the download goroutine has not finished.
func (l *Launcher) downloadRunning() bool {
	lg := l.getLog("download")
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

// refuseWhileBusy answers 409 and returns true when an install step is
// running, so a second click or a click on another step after a page reload
// cannot start anything meanwhile. The POSTs of download, preflight and update
// call it. Callers hold l.stepMu, so the check and the start of the new step
// cannot interleave with another request.
func (l *Launcher) refuseWhileBusy(w http.ResponseWriter, step string) bool {
	busy := l.runningStep()
	if busy == "" {
		return false
	}
	msg := busy + " is still running; wait for it to finish before starting " + step
	if busy == step {
		msg = step + " is already running"
	}
	http.Error(w, msg, http.StatusConflict)
	return true
}
