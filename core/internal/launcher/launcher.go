// Package launcher is the Go launcher behind the tts-webui command: it sets up
// an install, updates it and runs the app, which is the Go side (router, control
// API, engine processes) and the React UI. No micromamba is used and no Python
// app process is started: each engine has its own environment, installed from
// the Extensions page. Nothing reads an old installer_files/ env; an old install
// is left as it is.
//
// [Launcher] holds the state, and [Launcher.Register] adds the setup steps, the
// app's start and stop, and the Extensions and Storage routes to the control
// port. The app itself is supervised by serverpy/supervise.
//
// The other rules are with the code they govern: updating an archive install
// (archive.go, download.go), replacing the running launcher
// ([SwapPendingBinary]), the React UI's static export (react_ui_mode.go), and
// Docker and Colab ([WithSystemPython]).
package launcher

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"sync"
	"sync/atomic"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
	"github.com/rsxdalv/TTS-WebUI/core/internal/procs"
	"github.com/rsxdalv/TTS-WebUI/core/internal/server"
	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/supervise"
	"github.com/rsxdalv/TTS-WebUI/core/react_ui_backend"
)

// StepStatus is the JSON shape returned by GET /api/steps/status.
type StepStatus struct {
	Step    string `json:"step"`
	Done    bool   `json:"done"`
	Running bool   `json:"running,omitempty"`
	// Detail is a line to show with the step: an update waiting, or why it could
	// not be checked.
	Detail string `json:"detail,omitempty"`
	// Checking is true while the answer is still being worked out (the update
	// check asks the network); the page asks again shortly.
	Checking bool `json:"checking,omitempty"`
	// Restart is true when the step changed what the running launcher uses: the
	// page offers a Restart.
	Restart bool `json:"restart,omitempty"`
}

// Launcher holds shared mutable state for the step handlers.
type Launcher struct {
	root   paths.Root
	mu     sync.Mutex
	sprocs map[string]*procs.Proc // subprocess steps; nothing adds one (setProc has no caller)
	slogs  map[string]*Log        // log-only steps: download, update
	stepMu sync.Mutex             // held while a step request checks and starts (R2-3)
	sup    appSupervisor          // C3.2: app process supervisor

	updMu    sync.Mutex // guards updState and updAt (the update step's cached answer)
	updState updateState
	updAt    time.Time
	updBusy  bool // a background check is running

	restartNeeded atomic.Bool   // an update replaced files the running launcher still uses
	restartOnce   sync.Once     // closes restartCh once
	restartCh     chan struct{} // closed when the page asks the launcher to restart

	systemPython bool                   // the system platform (WithSystemPython)
	opts         options                // what New was given
	core         *react_ui_backend.Core // shared with the supervisor and the control port's front
	extOnce      sync.Once              // the Extensions page's stores, built on first use
	ext          *extHost
	extErr       error
}

// New creates a Launcher for the given install root.
func New(root paths.Root, opts ...Option) *Launcher {
	migrateFrontendDir(root.Dir())
	launcherPorts.Store(root.Dir(), buildOptions(opts).launcherPort)
	core := &react_ui_backend.Core{}
	opts = append(opts[:len(opts):len(opts)], withCore(core))
	return &Launcher{
		opts:         buildOptions(opts),
		core:         core,
		root:         root,
		restartCh:    make(chan struct{}),
		sprocs:       make(map[string]*procs.Proc),
		slogs:        make(map[string]*Log),
		sup:          newAppSupervisor(root, opts...),
		systemPython: buildOptions(opts).systemPython,
	}
}

// StartApp starts the app, as the Start button does. It returns once the app is
// started, not when it is ready. echo (set for a headless start: Docker logs, a
// Colab cell) is for the React front's output, but the front runs inside the
// launcher and offers no log stream, so nothing is copied to it today.
func (l *Launcher) StartApp(ctx context.Context, echo io.Writer) error {
	if err := l.sup.Start(ctx); err != nil {
		return err
	}
	if echo == nil {
		return nil
	}
	lines, cancel, ok := l.sup.SubscribeLogs(supervise.NameReact)
	if !ok {
		return nil
	}
	go func() {
		defer cancel()
		for line := range lines {
			fmt.Fprintf(echo, "[%s] %s\n", supervise.NameReact, line)
		}
	}()
	return nil
}

// StartFrontend starts the React UI alone, as the launcher does when it starts.
// An app that is already running is not an error.
func (l *Launcher) StartFrontend(ctx context.Context) error {
	err := l.sup.StartParts(ctx, supervise.NameReact)
	if err != nil && err.Error() == "app already running" {
		return nil
	}
	return err
}

// Downloaded is whether this folder holds the downloaded install (the first step of the launcher page).
func (l *Launcher) Downloaded() bool { return downloadDone(l.root) }

// RestartRequested is closed when the page has asked the launcher to restart.
func (l *Launcher) RestartRequested() <-chan struct{} { return l.restartCh }

// handleLauncherRestart asks the process to restart itself: it stops the app,
// closes the listener and starts again (with the downloaded program, if an
// update left one). It refuses while a step runs.
func (l *Launcher) handleLauncherRestart() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		l.stepMu.Lock()
		busy := l.downloadRunning() || l.updateRunning() || l.isStepRunning("mamba") || l.isStepRunning("install") || l.isStepRunning("update")
		l.stepMu.Unlock()
		if busy {
			http.Error(w, "a step is running; restart when it has finished", http.StatusConflict)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"ok":true}`))
		l.restartOnce.Do(func() { close(l.restartCh) })
	})
}

// Shutdown stops the app and any running install step, for a launcher that
// is exiting (Ctrl+C, SIGTERM, SIGHUP). It returns when they are gone.
func (l *Launcher) Shutdown() {
	var wg sync.WaitGroup
	wg.Add(1)
	go func() {
		defer wg.Done()
		l.sup.Stop()
	}()
	l.mu.Lock()
	var steps []*procs.Proc
	for _, p := range l.sprocs {
		if p != nil && p.Running() {
			steps = append(steps, p)
		}
	}
	l.mu.Unlock()
	for _, p := range steps {
		wg.Add(1)
		go func(p *procs.Proc) {
			defer wg.Done()
			_ = p.Stop()
		}(p)
	}
	wg.Wait()
}

// CleanupOrphans stops what a killed launcher left running for this install
// (Linux and macOS; Windows job objects leave nothing). It returns how many
// processes it stopped.
func (l *Launcher) CleanupOrphans() int { return sweepOrphans(l.root) }

// Register adds all /api/steps/* and /api/app/* endpoints to srv.
// The server's existing token guard covers these because they are registered
// under /api/.
func (l *Launcher) Register(srv *server.Server) {
	srv.Handle("GET /api/steps/status", l.handleStatus())

	srv.Handle("POST /api/steps/download", l.handleDownload())
	srv.Handle("GET /api/steps/download/stream", l.handleLogStream("download"))

	srv.Handle("POST /api/steps/preflight", l.handlePreflight())
	srv.Handle("POST /api/steps/preflight/fix/long-paths", l.handlePreflightFixLongPaths())
	srv.Handle("POST /api/steps/preflight/fix/msvc", l.handlePreflightFixMSVC())

	srv.Handle("POST /api/steps/update", l.handleUpdate())
	srv.Handle("POST /api/launcher/restart", l.handleLauncherRestart())
	srv.Handle("GET /api/steps/update/stream", l.handleUpdateStream())

	// C3.2: app supervisor endpoints (start/stop/restart/status/stream).
	// These replace the legacy /poll endpoint with SSE.
	srv.Handle("POST /api/app/start", l.handleAppStart())
	srv.Handle("POST /api/app/stop", l.handleAppStop())
	srv.Handle("POST /api/app/restart", l.handleAppRestart())
	srv.Handle("GET /api/app/status", l.handleAppStatus())
	srv.Handle("GET /api/app/status/stream", l.handleAppStatusStream())
	srv.Handle("GET /api/app/link", l.handleAppLink())
	srv.Handle("GET /api/app/lan", l.handleAppLAN())

	// Extensions page: list, install, uninstall, enable and disable, with the app stopped.
	l.registerExtensions(srv)
	l.registerStorage(srv)
}

// handleStatus answers GET /api/steps/status with a [StepStatus] for each of the
// steps download, preflight and update. It does not wait for the update check
// (see updateStatus).
func (l *Launcher) handleStatus() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// The update step asks the archive's published description. The answer is
		// cached for a minute.
		upd, updChecking := l.updateStatus()
		updRunning := l.isStepRunning("update") || l.updateRunning()

		// A running step is never reported done, so a reload during it shows it
		// running and keeps the later steps unavailable (R2-3).
		dlRunning := l.downloadRunning()
		statuses := []StepStatus{
			{Step: "download", Done: downloadDone(l.root) && !dlRunning, Running: dlRunning},
			{Step: "preflight", Done: preflightDone(l.root)},
		}
		statuses = append(statuses, StepStatus{Step: "update", Done: upd.Done && !updRunning, Running: updRunning, Detail: upd.Detail, Checking: updChecking, Restart: l.restartNeeded.Load() && !updRunning})
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(statuses)
	})
}

// isStepRunning returns true if the subprocess for the given step is alive.
func (l *Launcher) isStepRunning(step string) bool {
	l.mu.Lock()
	p := l.sprocs[step]
	l.mu.Unlock()
	if p == nil {
		return false
	}
	return p.Running()
}

// --- state helpers ---

func (l *Launcher) setProc(step string, p *procs.Proc) {
	l.mu.Lock()
	l.sprocs[step] = p
	l.mu.Unlock()
}

func (l *Launcher) getProc(step string) *procs.Proc {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.sprocs[step]
}

func (l *Launcher) setLog(step string, lg *Log) {
	l.mu.Lock()
	l.slogs[step] = lg
	l.mu.Unlock()
}

func (l *Launcher) getLog(step string) *Log {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.slogs[step]
}

// --- stream handlers ---

// handleProcStream is an SSE handler for subprocess-backed steps.
// Headers are flushed immediately so EventSource does not hang.
// Buffered history is replayed for reconnecting clients.
// Ends with "event: done" carrying the exit code when the process exits.
func (l *Launcher) handleProcStream(step string) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p := l.getProc(step)
		if p == nil {
			http.Error(w, "no active process for "+step, http.StatusNotFound)
			return
		}

		flusher, ok := server.SSEStart(w)
		if !ok {
			return
		}

		// Subscribe before reading history to avoid a race on new lines.
		live, unsub := p.Subscribe()
		defer unsub()

		// Replay buffered history.
		for _, line := range p.Lines() {
			if r.Context().Err() != nil {
				return
			}
			_, _ = fmt.Fprintf(w, "data: %s\n\n", line)
		}
		flusher.Flush()

		// Stream live lines; also watch for process exit.
		procDone := p.Done()
		for {
			select {
			case <-r.Context().Done():
				return
			case line, ok := <-live:
				if !ok {
					server.WriteSSEDone(w, flusher, p.ExitCode())
					return
				}
				_, _ = fmt.Fprintf(w, "data: %s\n\n", line)
				flusher.Flush()
			case <-procDone:
				// Drain any lines that arrived just before the channel closed.
				for {
					select {
					case line, ok := <-live:
						if !ok {
							goto sendDone
						}
						_, _ = fmt.Fprintf(w, "data: %s\n\n", line)
					default:
						goto sendDone
					}
				}
			sendDone:
				flusher.Flush()
				server.WriteSSEDone(w, flusher, p.ExitCode())
				return
			}
		}
	})
}

// --- C3.2: app supervisor HTTP handlers ---

// handleAppStart serves POST /api/app/start. Starting does not depend on the
// update step. ?part=react-ui, the app's only part, is the same as no part; any
// other value is a 400. A start while the app runs is a 409.
func (l *Launcher) handleAppStart() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var err error
		switch part := r.URL.Query().Get("part"); part {
		case "":
			err = l.sup.Start(context.Background())
		case "react-ui":
			err = l.sup.StartParts(context.Background(), part)
		default:
			http.Error(w, "unknown part "+part+" (react-ui)", http.StatusBadRequest)
			return
		}
		if err != nil {
			if err.Error() == "app already running" {
				http.Error(w, err.Error(), http.StatusConflict)
			} else {
				http.Error(w, err.Error(), http.StatusInternalServerError)
			}
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"ok":true}`))
	})
}

// handleAppStop serves POST /api/app/stop, with ?part as in handleAppStart.
func (l *Launcher) handleAppStop() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch part := r.URL.Query().Get("part"); part {
		case "":
			l.sup.Stop()
		case "react-ui":
			l.sup.StopPart(part)
		default:
			http.Error(w, "unknown part "+part+" (react-ui)", http.StatusBadRequest)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"ok":true}`))
	})
}

func (l *Launcher) handleAppRestart() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if err := l.sup.Restart(context.Background()); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"ok":true}`))
	})
}

func (l *Launcher) handleAppStatus() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(l.sup.Statuses())
	})
}

// handleAppStatusStream replaces the legacy /poll endpoint with an SSE stream.
// Clients receive a JSON ProcessStatus slice whenever a process starts or stops.
func (l *Launcher) handleAppStatusStream() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ch, cancel := l.sup.SubscribeStatus()
		defer cancel()
		server.SSE(w, r, ch)
	})
}

// handleAppLink returns the app URL when reachable, or an empty url field.
func (l *Launcher) handleAppLink() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		url := l.sup.AppLink()
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(struct {
			URL string `json:"url"`
		}{URL: url})
	})
}

// handleLogStream follows the log of a step (download, update) as SSE: the
// buffered lines, the new ones, then "event: done" with the exit code, which is
// 1 when the step failed. It is a 404 until the step has been started.
func (l *Launcher) handleLogStream(step string) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		lg := l.getLog(step)
		if lg == nil {
			http.Error(w, "no active download", http.StatusNotFound)
			return
		}

		flusher, ok := server.SSEStart(w)
		if !ok {
			return
		}

		live, unsub := lg.Subscribe()
		defer unsub()

		// Replay buffered history.
		for _, line := range lg.Lines() {
			if r.Context().Err() != nil {
				return
			}
			_, _ = fmt.Fprintf(w, "data: %s\n\n", line)
		}
		flusher.Flush()

		logDone := lg.Done()
		for {
			select {
			case <-r.Context().Done():
				return
			case line, ok := <-live:
				if !ok {
					server.WriteSSEDone(w, flusher, lg.ExitCode())
					return
				}
				_, _ = fmt.Fprintf(w, "data: %s\n\n", line)
				flusher.Flush()
			case <-logDone:
				// Drain remaining buffered lines.
				for {
					select {
					case line, ok := <-live:
						if !ok {
							goto logSendDone
						}
						_, _ = fmt.Fprintf(w, "data: %s\n\n", line)
					default:
						goto logSendDone
					}
				}
			logSendDone:
				flusher.Flush()
				server.WriteSSEDone(w, flusher, lg.ExitCode())
				return
			}
		}
	})
}

// handleUpdateStream follows the archive update's log. Before an update has been
// started it falls to the process stream, which answers 404: nothing registers a
// step process.
func (l *Launcher) handleUpdateStream() http.Handler {
	logStream, procStream := l.handleLogStream("update"), l.handleProcStream("update")
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if l.getLog("update") != nil {
			logStream.ServeHTTP(w, r)
			return
		}
		procStream.ServeHTTP(w, r)
	})
}
