package supervise

import (
	"context"
	"net/http"
	"sync"

	"github.com/rsxdalv/TTS-WebUI/core/internal/switches"
)

// Plan is what Config.Prepare decides for one Start. Zero fields keep the
// Config values.
type Plan struct {
	// Switches are the TTS_GO_* switches; they feed the React front.
	Switches switches.Set
	// PublicPort overrides Config.PublicPort for this run (the port from
	// config.json, which the Go router binds).
	PublicPort int
	// ReactPort overrides Config.ReactPort for this run (REACT_UI_PORT in the
	// launcher's environment). 0 keeps the Config value (3000).
	ReactPort int
	// PublicTLS overrides Config.PublicTLS for this run (config.json names a
	// certificate and key, and the router terminates TLS).
	PublicTLS bool
	// OpenBrowser overrides Config.OpenBrowser for this run. The launcher sets it from
	// inbrowser in config.json, and --no-browser turns it off.
	OpenBrowser *bool
	// ControlPort is the port of the control listener, the one that serves the
	// privileged actions. BlockPrivilegedOnMain makes the
	// public port refuse the privileged routes; it only has an effect with a
	// control port to send the user to. The launcher serves the control port
	// itself (launcher.StartControl); the supervisor only needs its number.
	ControlPort           int
	BlockPrivilegedOnMain bool
}

// GoSide is the Go side of the app, started before the front (the router, the
// control API and the extension processes).
type GoSide struct {
	// Close ends the Go side. It runs on Stop, at most once, and also when the
	// front could not be started.
	Close func()
	// CoreURL and CoreToken are the control API the React front calls.
	CoreURL, CoreToken string
	// Router is where the React UI is mounted when Config.FrontInRouter is on.
	// nil: the front keeps a listener of its own.
	Router Mounter
}

// Mounter is the part of the router the supervisor needs to serve the React UI
// from the public port.
type Mounter interface {
	AddHandler(prefix string, h http.Handler) error
	RemoveRoute(prefix string)
}

// ProcRef names a running child process, for the orphan record.
type ProcRef struct {
	Name string
	PID  int
}

// pidder is a runner that is a process and can report its pid.
type pidder interface{ Pid() int }

// frontRunner stands in where there is no child process: Go serves the static
// export itself. It is alive until stopped, and stopping calls closeFront. A second
// one holds the Go side (NameCore).
type frontRunner struct {
	closeFront func()
	once       sync.Once
	done       chan struct{}
}

func newFrontRunner(closeFront func()) *frontRunner {
	return &frontRunner{closeFront: closeFront, done: make(chan struct{})}
}

func (f *frontRunner) Start(context.Context, string, []string, string, []string) error {
	return nil
}
func (f *frontRunner) Stop() error {
	f.once.Do(func() { f.closeFront(); close(f.done) })
	return nil
}
func (f *frontRunner) Done() <-chan struct{} { return f.done }
func (f *frontRunner) ExitCode() int         { return 0 }
func (f *frontRunner) Lines() []string       { return nil }
