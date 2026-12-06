// Package system is the system platform: the Python, uv and npm on PATH. It is
// what a container, Colab or any environment the user manages looks like.
// Adopted, never installed.
package system

import (
	"context"
	"os"
	"os/exec"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/requires"
)

// Name is the platform's name.
const Name = "system"

// Options configure the platform.
type Options struct {
	Root paths.Root
	// Env (KEY=VALUE) is added to every command's environment after the
	// inherited one, so it overrides it.
	Env []string
	// Python, when set, is the program used for "python" instead of the one on
	// PATH (the dev servers extcatalogd and pipd take it from a flag).
	Python string
	// Prefix, when set, replaces the program of every command: it is run first and
	// gets the command's program and arguments after its own (tests point it at a
	// fake child).
	Prefix []string
	// Packages returns the env's distributions, for EntryStatus.
	Packages func(ctx context.Context) (map[string]string, error)
}

// Platform is the system platform.
type Platform struct {
	platform.Entries
	root   paths.Root
	env    []string
	python string
	prefix []string
}

var _ platform.Platform = (*Platform)(nil)

// New returns the platform for one install folder.
func New(o Options) *Platform {
	p := &Platform{root: o.Root, env: append([]string(nil), o.Env...), python: o.Python, prefix: append([]string(nil), o.Prefix...)}
	p.Entries = platform.Entries{Root: o.Root.Dir(), Cmd: p.Command, Packages: o.Packages}
	return p
}

// WithEnv returns a copy whose commands also carry env.
func (p *Platform) WithEnv(env []string) platform.Platform {
	q := *p
	q.env = append(append([]string(nil), p.env...), env...)
	q.Entries.Cmd = q.Command
	return &q
}

func (p *Platform) Name() string       { return Name }
func (p *Platform) Provides() []string { return []string{requires.MainPython} }

// Status says whether python can be started.
func (p *Platform) Status(context.Context) platform.Status {
	if len(p.prefix) > 0 {
		if _, err := exec.LookPath(p.prefix[0]); err != nil {
			return platform.Status{Detail: "no Python environment: " + p.prefix[0] + " was not found"}
		}
		return platform.Status{Ready: true}
	}
	if p.python != "" {
		if _, err := exec.LookPath(p.python); err != nil {
			return platform.Status{Detail: "no Python environment: " + p.python + " was not found"}
		}
		return platform.Status{Ready: true}
	}
	if _, err := exec.LookPath("python"); err != nil {
		return platform.Status{Detail: "no Python environment: python was not found on PATH"}
	}
	return platform.Status{Ready: true}
}

func (p *Platform) Install(context.Context, platform.Emit) error   { return platform.ErrNotInstallable }
func (p *Platform) Repair(context.Context, platform.Emit) error    { return platform.ErrNotInstallable }
func (p *Platform) Uninstall(context.Context, platform.Emit) error { return platform.ErrNotInstallable }

// Command runs argv straight from PATH. "python" of an own-venv entry is the
// venv's python.
func (p *Platform) Command(e *platform.Entry, argv []string) (platform.Command, error) {
	env := append(os.Environ(), p.env...)
	if c, ok := platform.OwnVenvCommand(p.root.Dir(), e, argv, env); ok {
		return c, nil
	}
	if len(p.prefix) > 0 {
		args := append(append([]string(nil), p.prefix[1:]...), argv...)
		return platform.Command{Program: p.prefix[0], Args: args, Env: env, Dir: p.root.Dir()}, nil
	}
	prog := argv[0]
	if prog == "python" && p.python != "" {
		prog = p.python
	}
	return platform.Command{Program: prog, Args: append([]string(nil), argv[1:]...), Env: env, Dir: p.root.Dir()}, nil
}
