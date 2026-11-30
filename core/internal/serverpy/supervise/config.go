package supervise

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/detect"
	"github.com/rsxdalv/TTS-WebUI/core/react_ui_backend"
)

// Defaults applied by New for zero Config fields.
const (
	DefaultPublicPort    = 7770
	DefaultReactPort     = 3000
	DefaultReadyTimeout  = 10 * time.Minute
	DefaultProbeInterval = 250 * time.Millisecond
)

// frontPort is the port the React UI answers on: the public port when the router
// serves it, ReactPort otherwise.
func (c Config) frontPort() int {
	if c.FrontInRouter {
		return c.PublicPort
	}
	return c.ReactPort
}

// Config describes the app: the Go side (router, control API, services) and the
// React UI front. The zero value is not usable: Root is required. All other fields have defaults (see New).
type Config struct {
	// Core, when set, is the control-API handle the React fronts share; the
	// supervisor fills it for each run and clears it when the run ends.
	Core *react_ui_backend.Core
	// Root is the install root (cwd of every child).
	Root paths.Root

	// PublicPort is the port the router answers on. It is used for readiness,
	// AppLink and the browser URL. 0 = 7770.
	PublicPort int
	// PublicTLS is set when the router serves the public port over TLS (the
	// readiness probe and the app link then use https). Plan.PublicTLS sets it
	// for one run.
	PublicTLS bool
	// ReactPort is the port the Go front serves the React UI on. 0 = 3000.
	ReactPort int
	// FrontInRouter serves the React UI from the router on the public port (at
	// "/") instead of a port of its own, when the Go side offers a router
	// (GoSide.Router). The status of the React part then reports the public
	// port. Without a router the front keeps ReactPort.
	FrontInRouter bool
	// FrontDevURL, when set, makes the React UI server answer pages and assets
	// from a Vite dev server (hot reload) instead of frontend/out. The export is
	// not built; the API routes are still the server's.
	FrontDevURL string
	// NoReact leaves the React UI out: the Go side (router, engines, the OpenAI
	// API) runs alone.
	NoReact bool

	// ExtraEnv (KEY=VALUE) is added to the platform's commands after the
	// inherited environment, so it overrides inherited values.
	ExtraEnv []string
	// OpenBrowser opens the app in a browser once the React UI is ready.
	OpenBrowser bool

	// ReadyTimeout bounds how long a child may stay in "starting". 0 = 10 min.
	// A child that misses it is marked failed; it is not killed.
	ReadyTimeout time.Duration

	// SystemPython selects the system platform: python, npm and uv straight
	// from PATH, for a container, Colab or any env the user manages. It
	// replaces Platform.
	SystemPython bool

	// Prepare runs at the start of every Start, after the GPU check and before
	// anything is started (switch checks, orphan sweep, React recover and
	// build). Its error aborts the Start. nil = the zero Plan.
	Prepare func(ctx context.Context) (Plan, error)
	// PrepareFront runs before the React UI front starts, in a Start and in a
	// later start of that part alone (it builds the static export). Its error
	// aborts that start. nil = nothing to prepare.
	PrepareFront func(ctx context.Context, plan Plan) error
	// StartGoSide starts the Go side (router, control API, extension processes) on
	// the platform the engines run on. nil = none.
	StartGoSide func(p platform.Platform) (*GoSide, error)
	// OnStarted is called with the processes after a successful Start (the
	// launcher records them for the orphan sweep).
	OnStarted func([]ProcRef)
	// OnStopped is called after every Stop, even when nothing ran, and after
	// a failed Start has stopped what it started.
	OnStopped func()

	// Platform is the runtime the engines run on. nil = the platform of the
	// install folder (detect.Detect), with ExtraEnv added to its commands.
	Platform platform.Platform
	// Opener opens a URL in a browser. nil = the system default browser.
	Opener func(url string) error
	// ProbeInterval is the readiness polling period. 0 = 250 ms.
	ProbeInterval time.Duration
}

// normalized returns a copy of c with defaults applied and slices copied, or
// an error when the configuration cannot work.
func (c Config) normalized() (Config, error) {
	if c.Root.Dir() == "" {
		return Config{}, errors.New("supervise: Config.Root is required")
	}
	if c.PublicPort == 0 {
		c.PublicPort = DefaultPublicPort
	}
	if c.ReactPort == 0 {
		c.ReactPort = DefaultReactPort
	}
	for _, p := range []struct {
		name string
		port int
	}{{"PublicPort", c.PublicPort}, {"ReactPort", c.ReactPort}} {
		if p.port < 0 || p.port > 65535 {
			return Config{}, fmt.Errorf("supervise: %s %d out of range", p.name, p.port)
		}
	}
	if !c.NoReact && c.ReactPort == c.PublicPort {
		return Config{}, fmt.Errorf("supervise: ReactPort and PublicPort are both %d", c.PublicPort)
	}
	if c.ReadyTimeout <= 0 {
		c.ReadyTimeout = DefaultReadyTimeout
	}
	if c.ProbeInterval <= 0 {
		c.ProbeInterval = DefaultProbeInterval
	}
	if c.Platform == nil || c.SystemPython {
		c.Platform = detect.Detect(detect.Options{Root: c.Root, SystemPython: c.SystemPython, Env: c.ExtraEnv})
	}
	if c.Opener == nil {
		c.Opener = OpenURL
	}
	c.ExtraEnv = append([]string(nil), c.ExtraEnv...)
	return c, nil
}
