// Package detect picks the platform an install folder runs on.
package detect

import (
	"context"
	"errors"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/system"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/uv"
)

// Options say how to build the platform.
type Options struct {
	Root paths.Root
	// SystemPython (--system-python) selects the system platform.
	SystemPython bool
	// Env is added to every command's environment (see system.Options.Env).
	Env []string
	// Packages returns the main env's distributions, for EntryStatus.
	Packages func(ctx context.Context) (map[string]string, error)
}

// Detect returns the platform of the folder: system when asked for (the Python,
// npm and uv on PATH: Docker, Colab, an env the user manages), otherwise the
// install has no main Python env (NoMainName): engines run in their own venvs on
// the uv platform and there is nothing else to run.
func Detect(o Options) platform.Platform {
	if o.SystemPython {
		return system.New(system.Options{Root: o.Root, Env: o.Env, Packages: o.Packages})
	}
	return newNoMain(o)
}

// NoMainName is the name of the platform of an install with no main Python env.
const NoMainName = "no-main-env"

// noMain is the platform of an install with no main Python env. It is never
// Ready (nothing in-process can be installed or started); "python" runs only
// for an own-venv entry, in its own venv, and "uv" is the uv platform's.
type noMain struct {
	platform.Entries
	root paths.Root
	uv   *uv.Platform
	env  []string
}

var _ platform.Platform = (*noMain)(nil)

func newNoMain(o Options) *noMain {
	p := &noMain{root: o.Root, uv: uv.New(uv.Options{Root: o.Root}), env: append([]string(nil), o.Env...)}
	p.Entries = platform.Entries{Root: o.Root.Dir(), Cmd: p.Command, Packages: o.Packages}
	return p
}

func (p *noMain) Name() string       { return NoMainName }
func (p *noMain) Provides() []string { return nil }

func (p *noMain) Status(context.Context) platform.Status {
	return platform.Status{Detail: "this install has no main Python environment: engines run in their own venvs (installed from the Extensions page)"}
}

func (p *noMain) Install(context.Context, platform.Emit) error   { return platform.ErrNotInstallable }
func (p *noMain) Repair(context.Context, platform.Emit) error    { return platform.ErrNotInstallable }
func (p *noMain) Uninstall(context.Context, platform.Emit) error { return platform.ErrNotInstallable }

// WithEnv returns a copy whose commands also carry env.
func (p *noMain) WithEnv(env []string) platform.Platform {
	q := *p
	q.env = append(append([]string(nil), p.env...), env...)
	q.Entries.Cmd = q.Command
	return &q
}

// Command resolves a logical program: "python" of an own-venv entry is its own
// venv's python, run directly, "uv" is the uv platform's. Anything else has no
// runtime here.
func (p *noMain) Command(e *platform.Entry, argv []string) (platform.Command, error) {
	if len(argv) == 0 {
		return platform.Command{}, errors.New("empty command")
	}
	// The uv platform's tools (git, ffmpeg) stay first on the one PATH that results.
	env := p.uv.EnvWith(p.env)
	if c, ok := platform.OwnVenvCommand(p.root.Dir(), e, argv, env); ok {
		return c, nil
	}
	if argv[0] == "uv" {
		c, err := p.uv.Command(nil, argv)
		if err != nil {
			return c, err
		}
		c.Env = env
		return c, nil
	}
	if argv[0] == "python" {
		return platform.Command{}, errors.New("this install has no main Python environment")
	}
	return platform.Command{}, errors.New(NoMainName + " does not provide " + argv[0])
}
