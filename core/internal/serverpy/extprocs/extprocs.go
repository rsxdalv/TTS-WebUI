// Package extprocs runs the proxy extensions of TTS WebUI, each as its own
// Python process: it spawns the process through procs (kill tree, ring-buffer
// logs), waits for its port, registers its route on the router and stops it.
//
// The launcher builds one [Manager] per run. The engine page (serverpy/engines),
// autostart, the OpenAI API and uninstall use it from Go; [Manager.Handler]
// serves the same operations as the control API.
//
// A package can run as two processes at once, one per variant (see
// [VariantShim]). [Options] has the limits on how many run and for how long.
//
// Not verified: engine processes have not been run on macOS.
package extprocs

import (
	"context"
	"errors"
	"fmt"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform"
	"net"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
	"github.com/rsxdalv/TTS-WebUI/core/internal/procs"
)

// RouteRegistrar is implemented by the router (*router.Router).
// AddRoute is idempotent: re-adding a prefix replaces its target.
type RouteRegistrar interface {
	AddRoute(prefix, target string) error
	RemoveRoute(prefix string)
}

// State is the lifecycle state of one extension process.
type State string

const (
	StateStarting State = "starting"
	StateReady    State = "ready"
	StateExited   State = "exited"
	StateFailed   State = "failed"
)

var (
	// ErrNotFound means no extension with that package name was ever started.
	ErrNotFound = errors.New("extension not found")
	// ErrInvalidPackage means the package name failed validation.
	ErrInvalidPackage = errors.New("invalid package name")
)

var pkgRe = regexp.MustCompile(`^[A-Za-z0-9_][A-Za-z0-9_.-]*$`)

// ValidatePackage checks a package name: [A-Za-z0-9_][A-Za-z0-9_.-]* without
// "..". The name becomes the venv folder and the route, so it must stay one safe
// path element.
func ValidatePackage(pkg string) error {
	if !pkgRe.MatchString(pkg) || strings.Contains(pkg, "..") {
		return fmt.Errorf("%w: %q", ErrInvalidPackage, pkg)
	}
	return nil
}

var harnessArgs = []string{"-m", "tts_webui.extensions_loader.proxy_harness"}

// An engine has variants. The default ("") is the Gradio engine: the package's own page, served by Gradio at
// /<pkg>. VariantShim is the same package run without Gradio (tts_webui/zero_gradio): a second process of it,
// at /zero-gradio/shim/<pkg>, that serves the tab's description and its call API for the frontend to draw.
// Both can run at once. See documentation/core-rewrite/ZERO-GRADIO.md.
const VariantShim = "shim"

// ErrInvalidVariant means the variant is not one of the above.
var ErrInvalidVariant = errors.New("invalid variant")

var shimHarnessArgs = []string{"-m", "tts_webui.zero_gradio.shim_harness"}

// VariantGradio is the explicit name of the Gradio engine, for routes where no variant means "the engine's
// default" (see DefaultVariant). Inside this package the Gradio engine is "" (entryKey, RoutePrefix).
const VariantGradio = "gradio"

// NormalizeVariant maps a name from outside to the variant used in this package: "" and "gradio" are the Gradio
// engine (""), "shim" is the shim; anything else is ErrInvalidVariant.
func NormalizeVariant(v string) (string, error) {
	switch v {
	case "", VariantGradio:
		return "", nil
	case VariantShim:
		return VariantShim, nil
	}
	return "", fmt.Errorf("%w: %q", ErrInvalidVariant, v)
}

// ValidateVariant checks a variant name ("" and "gradio" are the Gradio engine).
func ValidateVariant(v string) error {
	_, err := NormalizeVariant(v)
	return err
}

// DefaultVariant is the process an engine starts for a ui_stage: the shim for lite, the Gradio engine
// otherwise.
func DefaultVariant(stage string) string {
	switch stage {
	case "lite":
		return VariantShim
	}
	return ""
}

// RoutePrefix is where the router serves a variant of pkg.
func RoutePrefix(pkg, variant string) string {
	if variant == VariantShim {
		return "/zero-gradio/shim/" + pkg
	}
	return "/" + pkg
}

// entryKey is how a process is found: the package name for the Gradio engine, the name and the variant for
// another. "~" is not allowed in a package name (ValidatePackage), so the keys cannot collide.
func entryKey(pkg, variant string) string {
	if variant == "" {
		return pkg
	}
	return pkg + "~" + variant
}

// Options configure a Manager.
type Options struct {
	Root paths.Root
	// Platform resolves the program of every extension: its own venv's python
	// when .venvs/<pkg> has one, else the main env's. Its command environment is
	// the base environment of the children.
	Platform platform.Platform
	// ExtraEnv, when set, is asked at each start for KEY=VALUE variables that
	// Go computes for the extension. They win over the base environment. The
	// launcher passes the resolved decorators (TTS_WEBUI_DECORATORS) this way:
	// extension processes get no control token to ask for them.
	ExtraEnv func() ([]string, error)
	// PackageEnv, when set, is asked at each start for the KEY=VALUE variables
	// the package's own catalog entry wants (its "env" object). They win over
	// ExtraEnv and the base environment.
	PackageEnv func(pkg string) ([]string, error)
	// Routes receives AddRoute/RemoveRoute calls. May be nil.
	Routes RouteRegistrar
	// Token is the shared secret for the control API. Empty rejects all calls.
	Token string
	// ReadyTimeout is how long to probe before marking an extension failed
	// (default 120s). The process is left running and probing continues; if it
	// comes up later it turns ready and is routed.
	ReadyTimeout time.Duration
	// Logf receives diagnostic lines. May be nil.
	Logf func(format string, args ...any)
	// IdleTimeout stops a ready engine that has had no request for this long
	// and has none in flight. Zero turns idle stop off, which is the default:
	// most people do not want it. The launcher sets it from
	// TTS_ENGINE_IDLE_MINUTES.
	IdleTimeout time.Duration
	// MaxRunning caps the engines that run at once. When it is reached a start
	// stops the engine that was used longest ago and is not busy; if all are
	// busy the start fails with ErrCapReached. Zero means no cap. The launcher
	// sets it from TTS_ENGINE_MAX_RUNNING, 4 when unset.
	MaxRunning int
}

// StartRequest is the body of POST /api/extensions/{pkg}/start.
type StartRequest struct {
	// Port is used only if it is 1024-65535 and free; otherwise Go picks one.
	Port            int    `json:"port,omitempty"`
	OpenAIProxyHost string `json:"openai_proxy_host,omitempty"`
	// Variant is "" or "gradio" (the Gradio engine) or VariantShim.
	Variant string `json:"variant,omitempty"`
	// FallbackToGradio (set by Go only) says the shim is started as an engine's default: when it fails before it is
	// ready the Gradio engine is started instead, with the same OpenAIProxyHost, and the reason is kept.
	FallbackToGradio bool `json:"-"`
}

// StartResult is returned by Start.
type StartResult struct {
	Port           int  `json:"port"`
	Pid            int  `json:"pid"`
	AlreadyRunning bool `json:"already_running,omitempty"`
	// Variant is the process that was started or found ("" Gradio, "shim"); StartDefault is where it is chosen.
	Variant string `json:"variant,omitempty"`
}

// Status describes one extension.
type Status struct {
	Package  string `json:"package"`
	Variant  string `json:"variant,omitempty"`
	Port     int    `json:"port"`
	Pid      int    `json:"pid"`
	State    State  `json:"state"`
	Error    string `json:"error,omitempty"`
	ExitCode *int   `json:"exit_code,omitempty"`
	// Fallback is set on a Gradio engine that replaced a shim which failed to start: why it failed.
	Fallback string `json:"fallback,omitempty"`
}

type entry struct {
	pkg      string
	variant  string
	req      StartRequest // as normalised by Start
	key      string       // entryKey(pkg, variant)
	route    string       // RoutePrefix(pkg, variant)
	port     int
	pid      int
	proc     *procs.Proc
	cancel   context.CancelFunc
	state    State
	errMsg   string
	exitCode *int
	stopping bool
	inflight int           // requests being served through the router
	lastUsed time.Time     // last request start or end, else the start time
	dead     bool          // process has exited (set by watcher)
	exited   chan struct{} // closed after watcher updated state
}

// Manager owns the extension processes.
type Manager struct {
	opts Options
	mu   sync.Mutex // also serialises route calls; the registrar must be fast
	ents map[string]*entry
	// fallback is why the shim of a package failed as its default start (in memory, until the package is stopped
	// by the user or uninstalled); while it is set the default start of the package is the Gradio engine.
	fallback map[string]string
}

// New returns a Manager.
func New(o Options) *Manager {
	if o.ReadyTimeout <= 0 {
		o.ReadyTimeout = 120 * time.Second
	}
	return &Manager{opts: o, ents: map[string]*entry{}, fallback: map[string]string{}}
}

func (m *Manager) logf(f string, a ...any) {
	if m.opts.Logf != nil {
		m.opts.Logf(f, a...)
	}
}

// command is the python command of an extension: its own venv's when it has
// one, otherwise the platform's main env.
func (m *Manager) command(pkg string) (platform.Command, error) {
	return m.opts.Platform.Command(&platform.Entry{Package: pkg, Own: true}, []string{"python"})
}

func portUsable(p int) bool {
	l, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", p))
	if err != nil {
		return false
	}
	_ = l.Close()
	return true
}

func freePort() (int, error) {
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return 0, err
	}
	defer l.Close()
	return l.Addr().(*net.TCPAddr).Port, nil
}

// Start spawns the extension and returns right after the spawn, not when it
// listens. The process is the python of .venvs/<pkg>, or of the main env, running
// the module tts_webui.extensions_loader.proxy_harness (the shim:
// tts_webui.zero_gradio.shim_harness) in the install root. If the variant is
// already running it returns the current port and pid. ctx is only checked before
// spawning: the process outlives it.
func (m *Manager) Start(ctx context.Context, pkg string, req StartRequest) (StartResult, error) {
	if err := ValidatePackage(pkg); err != nil {
		return StartResult{}, err
	}
	if err := ctx.Err(); err != nil {
		return StartResult{}, err
	}
	variant, err := NormalizeVariant(req.Variant)
	if err != nil {
		return StartResult{}, err
	}
	req.Variant = variant
	if strings.Contains(req.OpenAIProxyHost, "\x00") {
		return StartResult{}, errors.New("invalid openai_proxy_host")
	}
	key := entryKey(pkg, req.Variant)

	m.mu.Lock()
	defer m.mu.Unlock()

	if old := m.ents[key]; old != nil && !old.dead {
		old.lastUsed = time.Now()
		return StartResult{Port: old.port, Pid: old.pid, AlreadyRunning: true, Variant: req.Variant}, nil
	}
	if err := m.makeRoomLocked(key); err != nil {
		return StartResult{}, err
	}

	pc, err := m.command(pkg)
	if err != nil {
		return StartResult{}, fmt.Errorf("no python for %s: %w", pkg, err)
	}

	port := req.Port
	if port < 1024 || port > 65535 || m.portTaken(port) || !portUsable(port) {
		var err error
		if port, err = freePort(); err != nil {
			return StartResult{}, fmt.Errorf("allocating port: %w", err)
		}
	}

	env, err := m.buildEnv(pkg, port, req, pc.Env)
	if err != nil {
		return StartResult{}, fmt.Errorf("environment of %s: %w", pkg, err)
	}
	cctx, cancel := context.WithCancel(context.Background())
	e := &entry{pkg: pkg, variant: req.Variant, req: req, key: key, route: RoutePrefix(pkg, req.Variant), port: port, state: StateStarting, lastUsed: time.Now(), cancel: cancel, proc: &procs.Proc{}, exited: make(chan struct{})}
	harness := harnessArgs
	if req.Variant == VariantShim {
		harness = shimHarnessArgs
	}
	args := append(append([]string{}, pc.Args...), harness...)
	if err := e.proc.Start(cctx, pc.Program, args, m.opts.Root.Dir(), env); err != nil {
		cancel()
		e.state, e.errMsg, e.dead = StateFailed, "spawn: "+err.Error(), true
		close(e.exited)
		m.ents[key] = e
		return StartResult{}, fmt.Errorf("spawning %s: %w", key, err)
	}
	e.pid = e.proc.Pid()
	m.ents[key] = e
	m.logf("extprocs: started %s pid=%d port=%d", key, e.pid, port)
	go m.watch(e)
	go m.probe(e)
	return StartResult{Port: port, Pid: e.pid, Variant: req.Variant}, nil
}

// StartDefault starts the engine's default process for its ui_stage: the shim for lite, the Gradio
// engine otherwise. A shim started this way falls back to the Gradio engine if it fails before it is ready; once it
// has, the default is the Gradio engine until the package is stopped or the app restarts (so a broken shim is not
// tried again and again). The result says which process it is; Status.Fallback says why it fell back.
func (m *Manager) StartDefault(ctx context.Context, pkg, stage string, req StartRequest) (StartResult, error) {
	req.Variant = DefaultVariant(stage)
	if req.Variant == VariantShim {
		if m.Fallback(pkg) != "" {
			req.Variant = ""
		} else {
			req.FallbackToGradio = true
		}
	}
	return m.Start(ctx, pkg, req)
}

// Fallback is why the shim of pkg failed as its default start, "" if it did not (or the package was stopped since).
func (m *Manager) Fallback(pkg string) string {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.fallback[pkg]
}

func (m *Manager) portTaken(p int) bool {
	for _, e := range m.ents {
		if !e.dead && e.port == p {
			return true
		}
	}
	return false
}

func envKey(kv string) string {
	k, _, _ := strings.Cut(kv, "=")
	if runtime.GOOS == "windows" {
		k = strings.ToUpper(k)
	}
	return k
}

func dropEnv(env []string, k string) []string {
	want := envKey(k + "=")
	out := make([]string, 0, len(env)+1)
	for _, kv := range env {
		if envKey(kv) != want {
			out = append(out, kv)
		}
	}
	return out
}

func setEnv(env []string, k, v string) []string {
	return append(dropEnv(env, k), k+"="+v)
}

func getEnv(env []string, k string) string {
	want := envKey(k + "=")
	for _, kv := range env {
		if envKey(kv) == want {
			_, v, _ := strings.Cut(kv, "=")
			return v
		}
	}
	return ""
}

// shimPath puts the folder with the stand-in gradio packages first on a PYTHONPATH, so the extension's own
// `import gradio` finds them before the real package in the venv.
func (m *Manager) shimPath(old string) string {
	dir := filepath.Join(m.opts.Root.Dir(), "tts_webui", "zero_gradio", "shim")
	if old == "" {
		return dir
	}
	return dir + string(os.PathListSeparator) + old
}

// buildEnv is the environment of one extension process. Later entries win:
//
//  1. base, the platform's command environment (the launcher's plus .env and
//     .env.user);
//  2. Options.ExtraEnv;
//  3. Options.PackageEnv.
//
// If 2 or 3 fails, the extension is not started. What Go removes and sets after
// them cannot be overridden by any of the three: the control token and URL,
// GRADIO_SERVER_PORT, TTS_WEBUI_EXTENSION_PACKAGE, OPENAI_PROXY_HOST when the
// start names one, and the variant's own variables.
func (m *Manager) buildEnv(pkg string, port int, req StartRequest, base []string) ([]string, error) {
	env := append([]string{}, base...)
	if m.opts.ExtraEnv != nil {
		extra, err := m.opts.ExtraEnv()
		if err != nil {
			return nil, err
		}
		for _, kv := range extra {
			k, v, _ := strings.Cut(kv, "=")
			env = setEnv(env, k, v)
		}
	}
	if m.opts.PackageEnv != nil {
		own, err := m.opts.PackageEnv(pkg)
		if err != nil {
			return nil, err
		}
		for _, kv := range own {
			k, v, _ := strings.Cut(kv, "=")
			env = setEnv(env, k, v)
		}
	}
	// The control token must never reach third-party extension code.
	env = dropEnv(env, "TTS_CORE_TOKEN")
	env = dropEnv(env, "TTS_CORE_URL")
	env = setEnv(env, "GRADIO_SERVER_PORT", fmt.Sprint(port))
	if req.Variant == VariantShim {
		// No Gradio in this process: nothing to give a root path to, and the shim goes first on the path.
		env = dropEnv(env, "GRADIO_ROOT_PATH")
		env = setEnv(env, "PYTHONPATH", m.shimPath(getEnv(env, "PYTHONPATH")))
		env = setEnv(env, "TTS_WEBUI_UI_VARIANT", VariantShim)
	} else {
		env = setEnv(env, "GRADIO_ROOT_PATH", "/"+pkg)
	}
	env = setEnv(env, "TTS_WEBUI_EXTENSION_PACKAGE", pkg)
	if req.OpenAIProxyHost != "" {
		env = setEnv(env, "OPENAI_PROXY_HOST", req.OpenAIProxyHost)
	}
	return env, nil
}

// removeRoute must be called with m.mu held.
func (m *Manager) removeRoute(prefix string) {
	if m.opts.Routes != nil {
		m.opts.Routes.RemoveRoute(prefix)
	}
}

func (m *Manager) watch(e *entry) {
	e.proc.Wait()
	code := e.proc.ExitCode()
	m.mu.Lock()
	e.dead = true
	e.exitCode = &code
	if m.ents[e.key] == e {
		m.removeRoute(e.route)
	}
	switch {
	case e.stopping || e.state == StateReady:
		e.state = StateExited
	default:
		e.state = StateFailed
		if e.errMsg == "" {
			e.errMsg = fmt.Sprintf("exited before ready (code %d)", code)
		}
	}
	// A shim started as the engine's default that failed: the Gradio engine takes over. The reason is kept in the
	// same step that marks the shim dead, so nobody sees a failed default with no fallback behind it.
	fallbackTo := e.state == StateFailed && e.variant == VariantShim && e.req.FallbackToGradio && m.ents[e.key] == e
	if fallbackTo {
		m.fallback[e.pkg] = shimFailure(e)
	}
	m.mu.Unlock()
	e.cancel()
	close(e.exited)
	m.logf("extprocs: %s exited code=%d state=%s", e.key, code, e.state)
	if e.state == StateFailed {
		// The reason is in the engine's own output; without this it is only on the
		// token-only control API.
		lines := e.proc.Lines()
		if len(lines) > 30 {
			lines = lines[len(lines)-30:]
		}
		m.logf("extprocs: %s output before it exited:\n%s", e.key, strings.Join(lines, "\n"))
	}
	if fallbackTo {
		m.logf("extprocs: %s: the shim failed (%s); starting the Gradio engine instead", e.pkg, m.Fallback(e.pkg))
		if _, err := m.Start(context.Background(), e.pkg, StartRequest{OpenAIProxyHost: e.req.OpenAIProxyHost}); err != nil {
			m.logf("extprocs: %s: the Gradio engine did not start either: %v", e.pkg, err)
		}
	}
}

// shimFailure is why a shim exited before it was ready: the line of its output that names a missing piece of the
// gradio stand-in ("gradio shim has no 'X'"), else the error of the entry.
func shimFailure(e *entry) string {
	lines := e.proc.Lines()
	for i := len(lines) - 1; i >= 0; i-- {
		if strings.Contains(lines[i], "gradio shim has no") {
			return strings.TrimSpace(lines[i])
		}
	}
	return e.errMsg
}

// probe waits until the extension's port accepts TCP, which is what ready means,
// or until the process exits.
func (m *Manager) probe(e *entry) {
	done := e.proc.Done()
	deadline := time.Now().Add(m.opts.ReadyTimeout)
	timedOut := false
	addr := fmt.Sprintf("127.0.0.1:%d", e.port)
	tick := time.NewTicker(250 * time.Millisecond)
	defer tick.Stop()
	for {
		if c, err := net.DialTimeout("tcp", addr, 500*time.Millisecond); err == nil {
			_ = c.Close()
			m.markReady(e)
			return
		}
		if !timedOut && time.Now().After(deadline) {
			timedOut = true
			m.mu.Lock()
			if !e.dead && !e.stopping && e.state == StateStarting {
				e.state = StateFailed
				e.errMsg = fmt.Sprintf("not ready within %s (process still running)", m.opts.ReadyTimeout)
			}
			m.mu.Unlock()
		}
		select {
		case <-done:
			return
		case <-tick.C:
		}
	}
}

// markReady adds the route and reports ready under one lock, so an extension is
// never seen ready without its route. The route goes when the process is stopped
// or exits, and comes back on the next start.
func (m *Manager) markReady(e *entry) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if e.dead || e.stopping || m.ents[e.key] != e {
		return
	}
	e.state, e.errMsg = StateReady, ""
	if m.opts.Routes != nil {
		if err := m.opts.Routes.AddRoute(e.route, fmt.Sprintf("http://127.0.0.1:%d", e.port)); err != nil {
			e.state, e.errMsg = StateFailed, "route registration: "+err.Error()
			m.logf("extprocs: %s: %v", e.key, err)
		}
	}
}

// Stop removes the route and stops the process tree of the Gradio engine of
// pkg. Stopping an extension that already exited is a no-op; an unknown package
// returns ErrNotFound.
func (m *Manager) Stop(pkg string) error { return m.StopVariant(pkg, "") }

// StopVariant stops one variant of pkg (see VariantShim); the other keeps running.
func (m *Manager) StopVariant(pkg, variant string) error {
	if err := ValidatePackage(pkg); err != nil {
		return err
	}
	variant, err := NormalizeVariant(variant)
	if err != nil {
		return err
	}
	// a stop is the user's (or an uninstall's) word: the next default start tries the shim again
	m.mu.Lock()
	delete(m.fallback, pkg)
	m.mu.Unlock()
	return m.stopKey(entryKey(pkg, variant))
}

// stopKey removes the route, then stops the process through procs: a graceful
// signal (CTRL_BREAK on Windows), and a kill of the process tree after 5 s.
func (m *Manager) stopKey(key string) error {
	m.mu.Lock()
	e := m.ents[key]
	if e == nil {
		m.mu.Unlock()
		return ErrNotFound
	}
	e.stopping = true
	m.removeRoute(e.route)
	m.mu.Unlock()

	_ = e.proc.Stop()
	select {
	case <-e.exited:
		return nil
	case <-time.After(10 * time.Second):
		return fmt.Errorf("extension %s did not exit", key)
	}
}

// StopAll stops every extension. The Manager stays usable afterwards.
func (m *Manager) StopAll() {
	m.mu.Lock()
	keys := make([]string, 0, len(m.ents))
	for k, e := range m.ents {
		if !e.dead {
			keys = append(keys, k)
		}
	}
	m.mu.Unlock()
	var wg sync.WaitGroup
	for _, k := range keys {
		wg.Add(1)
		go func(k string) { defer wg.Done(); _ = m.stopKey(k) }(k)
	}
	wg.Wait()
}

// List returns all known extension processes sorted by package name, the Gradio engine before its variants.
func (m *Manager) List() []Status {
	m.mu.Lock()
	defer m.mu.Unlock()
	out := make([]Status, 0, len(m.ents))
	for _, e := range m.ents {
		st := Status{Package: e.pkg, Variant: e.variant, Port: e.port, Pid: e.pid, State: e.state, Error: e.errMsg, ExitCode: e.exitCode}
		if e.variant == "" {
			st.Fallback = m.fallback[e.pkg]
		}
		out = append(out, st)
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Package != out[j].Package {
			return out[i].Package < out[j].Package
		}
		return out[i].Variant < out[j].Variant
	})
	return out
}

func (m *Manager) get(key string) (*entry, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if e := m.ents[key]; e != nil {
		return e, nil
	}
	return nil, ErrNotFound
}

// Lines returns the buffered output lines of the extension.
func (m *Manager) Lines(pkg string) ([]string, error) { return m.LinesVariant(pkg, "") }

// LinesVariant is Lines for a variant of pkg.
func (m *Manager) LinesVariant(pkg, variant string) ([]string, error) {
	variant, err := NormalizeVariant(variant)
	if err != nil {
		return nil, err
	}
	e, err := m.get(entryKey(pkg, variant))
	if err != nil {
		return nil, err
	}
	return e.proc.Lines(), nil
}

// Subscribe streams future output lines of the extension.
func (m *Manager) Subscribe(pkg string) (<-chan string, func(), error) {
	e, err := m.get(entryKey(pkg, ""))
	if err != nil {
		return nil, nil, err
	}
	ch, cancel := e.proc.Subscribe()
	return ch, cancel, nil
}

// StopIfRunning stops the processes of pkg (the Gradio engine and its variants)
// that are starting or ready, and reports whether it stopped one: an uninstall
// needs them gone. An engine that never started or already exited is left alone.
// So is one marked failed, even if its process still runs after ReadyTimeout.
func (m *Manager) StopIfRunning(pkg string) bool {
	m.mu.Lock()
	delete(m.fallback, pkg)
	m.mu.Unlock()
	stopped := false
	for _, st := range m.List() {
		if st.Package == pkg && (st.State == StateStarting || st.State == StateReady) {
			if m.StopVariant(pkg, st.Variant) == nil {
				stopped = true
			}
		}
	}
	return stopped
}
