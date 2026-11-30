// Package supervise runs the TTS WebUI app under supervision: the Go side (the
// router on the public port, the control API, the engine processes) and the React
// UI front it serves.
//
// It reports the readiness of the front (starting, ready, exited, failed) in the
// status, serves it on a configurable public port, and opens the browser once it
// is ready. There is no auto-restart.
package supervise

import (
	"context"
	"crypto/tls"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"sync"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/procs"
	"github.com/rsxdalv/TTS-WebUI/core/react_ui_backend"
)

// Process names, as they appear in the status.
const (
	NameReact = "react-ui"
	// NameCore is the Go side (router, control API, services). It is held for
	// the whole run and is not part of the status.
	NameCore     = "go-core"
	logTailLines = 50
)

// State is the lifecycle state of one process.
type State string

const (
	StateStopped  State = "stopped"  // never started, or stopped on request
	StateStarting State = "starting" // spawned, port not answering yet
	StateReady    State = "ready"    // port answers
	StateStopping State = "stopping" // Stop requested, process still alive
	StateExited   State = "exited"   // ended by itself
	StateFailed   State = "failed"   // could not start, or not ready in time
	StateDisabled State = "disabled" // not part of this run (NoReact)
)

// ErrAlreadyRunning is returned by Start while any process is alive. Its text
// matches what the launcher handlers compare against.
var ErrAlreadyRunning = errors.New("app already running")

// ProcessStatus is one entry of the status JSON. name and running are the
// legacy fields; the rest is additive.
type ProcessStatus struct {
	Name     string   `json:"name"`
	Running  bool     `json:"running"`
	State    State    `json:"state"`
	Port     int      `json:"port,omitempty"`
	PID      int      `json:"pid,omitempty"`
	ExitCode *int     `json:"exit_code,omitempty"`
	Error    string   `json:"error,omitempty"`
	LogTail  []string `json:"log_tail,omitempty"`
}

// runner is the part of *procs.Proc the supervisor uses. A runner that also
// has `Pid() int` (procs.Proc does) gets its pid reported.
type runner interface {
	Start(ctx context.Context, name string, args []string, cwd string, env []string) error
	Stop() error
	Done() <-chan struct{}
	ExitCode() int
	Lines() []string
}

// managed is one child. Mutable fields are guarded by Supervisor.mu.
type managed struct {
	name  string
	port  int // the port reported in the status
	probe probeFunc
	r     runner

	state    State
	errMsg   string
	alive    bool
	exited   bool
	exitCode int
	stopping bool

	ready    chan struct{} // closed on first ready
	gone     chan struct{} // closed when it can no longer become ready
	finished chan struct{} // closed when the exit has been recorded
}

func newManaged(name string, port int, probe probeFunc) *managed {
	return &managed{
		name: name, port: port, probe: probe, state: StateStarting,
		ready: make(chan struct{}), gone: make(chan struct{}), finished: make(chan struct{}),
	}
}

func (m *managed) probeAt() int { return m.port }

func (m *managed) markReady() { // mu held
	select {
	case <-m.ready:
	default:
		close(m.ready)
	}
}

func (m *managed) markGone() { // mu held
	select {
	case <-m.gone:
	default:
		close(m.gone)
	}
}

type statusSub struct{ ch chan string }

// Supervisor manages the app process group.
type Supervisor struct {
	cfg       Config
	newRunner func() runner

	// startMu serializes starts: two requests at once must not both see an
	// empty run and both bind the ports.
	startMu sync.Mutex

	mu     sync.Mutex
	cur    []*managed // current generation, in start order; nil before first Start
	pub    int        // public port of the current run; 0 = cfg.PublicPort
	pubTLS bool       // the current run serves the public port over TLS

	// supCtx/supCancel is supervisor-owned; it is never an HTTP request
	// context, which would kill the app when the handler returned.
	supCtx    context.Context
	supCancel context.CancelFunc
	run       *runState // the run that is up; nil before the first start and after Stop

	subMu sync.Mutex // guards subs; held while fanning out (sends never block)
	subs  []*statusSub
}

// New validates cfg and returns a stopped Supervisor.
func New(cfg Config) (*Supervisor, error) {
	n, err := cfg.normalized()
	if err != nil {
		return nil, err
	}
	return &Supervisor{
		cfg:       n,
		newRunner: func() runner { return &procs.Proc{} },
	}, nil
}

// Config returns the normalized configuration.
func (s *Supervisor) Config() Config { return s.cfg }

type procDef struct {
	name  string
	port  int
	probe probeFunc
	// static: no process, the Go front is the child.
	static bool
}

// defs lists the parts of one run. c is the Config with the Plan applied. The
// React UI is served by Go from the static export; there is no process to run.
func (s *Supervisor) defs(c Config) []procDef {
	if c.NoReact {
		return nil
	}
	port := c.ReactPort
	if c.FrontInRouter {
		port = c.PublicPort // served by the router
	}
	return []procDef{{name: NameReact, port: port, probe: tcpProbe, static: true}}
}

// aliveLocked reports whether anything of the run is alive: the front or the Go
// side.
func (s *Supervisor) aliveLocked() bool {
	for _, m := range s.cur {
		if m.alive {
			return true
		}
	}
	return false
}

// runState is what a later start of one part needs from the run that is up.
type runState struct {
	c    Config
	plan Plan
	core *react_ui_backend.Core
	side *GoSide
	ctx  context.Context
}

// Start launches the app: the Go side and the React UI front.
func (s *Supervisor) Start(setupCtx context.Context) error {
	return s.StartParts(setupCtx, NameReact)
}

// StartParts launches the named parts (NameReact is the only one). With nothing
// running, it starts a run and only those parts in it. With a run up, it starts
// the wanted parts that are not alive. ErrAlreadyRunning means every wanted part
// is already alive. With NoReact the run is the Go side alone.
func (s *Supervisor) StartParts(setupCtx context.Context, parts ...string) error {
	if err := setupCtx.Err(); err != nil {
		return err
	}
	s.startMu.Lock()
	defer s.startMu.Unlock()
	want := map[string]bool{}
	for _, p := range parts {
		if p != NameReact {
			return fmt.Errorf("unknown part %q", p)
		}
		want[p] = true
	}
	if s.cfg.NoReact {
		delete(want, NameReact)
	}
	s.mu.Lock()
	run, running := s.run, s.aliveLocked()
	s.mu.Unlock()
	switch {
	case running && run != nil:
		return s.startMore(setupCtx, run, want)
	case running:
		return ErrAlreadyRunning
	}
	return s.startFresh(setupCtx, want)
}

// startFront starts the Go front (the React UI server) of a run.
//
// With Config.FrontInRouter and a router on the Go side, the front is the router's
// "/" route (in this process, on the public port; its Host and Origin guards use
// the public port). Otherwise it listens on ReactPort. The returned function
// ends it.
func (s *Supervisor) startFront(c Config, plan Plan, core *react_ui_backend.Core, side *GoSide) (func(), error) {
	cfg := react_ui_backend.Config{
		Root:         c.Root.Dir(),
		Port:         c.ReactPort,
		Routes:       plan.Switches,
		LAN:          plan.Switches.ProxyLAN,
		AllowedHosts: plan.Switches.ProxyAllowedHosts,
		Core:         core,
		DevURL:       c.FrontDevURL,
	}
	// The control port is the launcher's own listener, up before any app. The
	// normal port blocks the privileged routes and sends people to it.
	if plan.ControlPort > 0 {
		cfg.ControlPort = plan.ControlPort
		if plan.BlockPrivilegedOnMain {
			cfg.Privileged = react_ui_backend.PrivilegedBlocked
		}
	}
	if c.FrontInRouter && side != nil && side.Router != nil {
		cfg.Port = c.PublicPort
		h, err := react_ui_backend.NewHandler(cfg)
		if err != nil {
			return nil, fmt.Errorf("starting the React UI server: %w", err)
		}
		if err := side.Router.AddHandler("/", h); err != nil {
			return nil, fmt.Errorf("mounting the React UI on the router: %w", err)
		}
		if plan.Switches.ProxyLAN {
			slog.Warn(react_ui_backend.LANWarning(c.PublicPort))
		}
		return func() { side.Router.RemoveRoute("/") }, nil
	}
	front, err := react_ui_backend.Start(cfg)
	if err != nil {
		return nil, fmt.Errorf("starting the React UI server: %w", err)
	}
	if plan.Switches.ProxyLAN {
		slog.Warn(react_ui_backend.LANWarning(c.ReactPort))
	}
	return front.Close, nil
}

// launchChild starts one part. mu is held. The returned managed is always
// usable in the status.
func (s *Supervisor) launchChild(ctx context.Context, d procDef, closeFront func()) (*managed, error) {
	m := newManaged(d.name, d.port, d.probe)
	r := newFrontRunner(closeFront) // the Go front is not a program
	if err := r.Start(ctx, "", nil, "", nil); err != nil {
		m.state, m.errMsg = StateFailed, err.Error()
		m.markGone()
		return m, fmt.Errorf("starting %s: %w", d.name, err)
	}
	m.r, m.alive = r, true
	go s.watch(m)
	go s.probeLoop(ctx, m)
	return m, nil
}

// startFresh starts a run with the wanted parts. setupCtx covers setup work
// only; the run lives under a supervisor-owned context. On a partial start
// failure everything already started is stopped and the error names the
// failed part.
func (s *Supervisor) startFresh(setupCtx context.Context, want map[string]bool) error {
	var plan Plan
	if s.cfg.Prepare != nil {
		var err error
		if plan, err = s.cfg.Prepare(setupCtx); err != nil {
			return err
		}
	}
	if want[NameReact] && s.cfg.PrepareFront != nil {
		if err := s.cfg.PrepareFront(setupCtx, plan); err != nil {
			return err
		}
	}
	// c is the Config of this run: the plan's overrides applied.
	c := s.cfg
	if plan.PublicPort != 0 {
		c.PublicPort = plan.PublicPort
	}
	if plan.ReactPort != 0 {
		c.ReactPort = plan.ReactPort
	}
	if plan.PublicTLS {
		c.PublicTLS = true
	}
	if plan.OpenBrowser != nil {
		c.OpenBrowser = *plan.OpenBrowser
	}
	if !c.NoReact && !c.FrontInRouter && c.ReactPort == c.PublicPort {
		return fmt.Errorf("ReactPort and PublicPort are both %d", c.PublicPort)
	}

	// One Core for every run: the control port's front (the launcher's) shares it,
	// so its pages reach the control API of whichever run is up, and none after.
	core := s.cfg.Core
	if core == nil {
		core = &react_ui_backend.Core{}
	}
	// The Go side comes first: the front may be mounted on its router.
	var side *GoSide
	if s.cfg.StartGoSide != nil {
		var err error
		side, err = s.cfg.StartGoSide(c.Platform)
		if err != nil {
			return fmt.Errorf("starting the Go side: %w", err)
		}
	}
	var closeOnce sync.Once
	closeSide := func() {
		if side != nil && side.Close != nil {
			closeOnce.Do(func() {
				side.Close()
				core.Set("", "")
			})
		}
	}
	if side != nil {
		core.Set(side.CoreURL, side.CoreToken)
	}
	closeFront := func() {}
	if want[NameReact] {
		var err error
		if closeFront, err = s.startFront(c, plan, core, side); err != nil {
			closeSide()
			return err
		}
	}

	s.mu.Lock()
	if s.aliveLocked() {
		s.mu.Unlock()
		closeFront()
		closeSide()
		return ErrAlreadyRunning
	}
	if s.supCancel != nil {
		s.supCancel()
	}
	ctx, cancel := context.WithCancel(context.Background())
	s.supCtx, s.supCancel = ctx, cancel
	s.pub = c.PublicPort
	s.pubTLS = c.PublicTLS
	s.run = &runState{c: c, plan: plan, core: core, side: side, ctx: ctx}

	gen := make([]*managed, 0, 2)
	// The Go side has its own lifetime: it is held by a runner of its own that
	// lives until Stop. It is not part of the status.
	if side != nil && side.Close != nil {
		hold := newManaged(NameCore, 0, nil)
		var hr runner = newFrontRunner(closeSide)
		hold.r, hold.alive, hold.state = hr, true, StateReady
		hold.markReady()
		gen = append(gen, hold)
		go s.watch(hold)
	}
	s.cur = gen
	var startErr error
	for _, d := range s.defs(c) {
		if !want[d.name] {
			continue
		}
		m, err := s.launchChild(ctx, d, closeFront)
		gen = append(gen, m)
		s.cur = gen
		if err != nil {
			startErr = err
			break
		}
	}
	if startErr != nil {
		s.run = nil
		s.mu.Unlock()
		// Whatever belongs to a child that never started is closed here.
		closeFront()
		closeSide()
		s.stopGeneration(gen, cancel)
		return startErr
	}
	if c.OpenBrowser {
		go s.openBrowser(ctx, gen, publicURLScheme(c.frontPort(), c.PublicTLS && c.FrontInRouter))
	}
	refs := s.refsLocked()
	s.mu.Unlock()
	if s.cfg.OnStarted != nil {
		s.cfg.OnStarted(refs)
	}
	s.publish()
	return nil
}

// startMore starts the wanted parts that are not alive in the run that is up.
func (s *Supervisor) startMore(setupCtx context.Context, run *runState, want map[string]bool) error {
	s.mu.Lock()
	need := map[string]bool{}
	for n := range want {
		if !s.partAliveLocked(n) {
			need[n] = true
		}
	}
	s.mu.Unlock()
	if len(need) == 0 {
		return ErrAlreadyRunning
	}

	// The slow work (building the export) happens outside the lock.
	closeFront := func() {}
	if need[NameReact] {
		if s.cfg.PrepareFront != nil {
			if err := s.cfg.PrepareFront(setupCtx, run.plan); err != nil {
				return err
			}
		}
		var err error
		if closeFront, err = s.startFront(run.c, run.plan, run.core, run.side); err != nil {
			return err
		}
	}

	s.mu.Lock()
	if s.run != run || !s.aliveLocked() {
		s.mu.Unlock()
		closeFront()
		return errors.New("the app was stopped while it was starting")
	}
	var startErr error
	for _, d := range s.defs(run.c) {
		if !need[d.name] {
			continue
		}
		m, err := s.launchChild(run.ctx, d, closeFront)
		kept := s.cur[:0:0]
		for _, o := range s.cur {
			if o.name != d.name {
				kept = append(kept, o)
			}
		}
		s.cur = append(kept, m)
		if err != nil {
			startErr = err
			break
		}
	}
	if startErr != nil {
		s.mu.Unlock()
		closeFront()
		s.publish()
		return startErr
	}
	refs := s.refsLocked()
	s.mu.Unlock()
	if s.cfg.OnStarted != nil {
		s.cfg.OnStarted(refs)
	}
	s.publish()
	return nil
}

// partAliveLocked reports whether the named part is alive. mu is held.
func (s *Supervisor) partAliveLocked(name string) bool {
	for _, m := range s.cur {
		if m.name == name && m.alive {
			return true
		}
	}
	return false
}

// refsLocked lists the pids of the current generation. mu is held.
func (s *Supervisor) refsLocked() []ProcRef {
	var refs []ProcRef
	for _, m := range s.cur {
		if m.r == nil {
			continue
		}
		if p, ok := m.r.(pidder); ok {
			refs = append(refs, ProcRef{Name: m.name, PID: p.Pid()})
		}
	}
	return refs
}

// StopPart stops a part. The React UI is the app's only part, so this is Stop:
// the Go side and its ports are released with it.
func (s *Supervisor) StopPart(name string) {
	if name == NameReact {
		s.Stop()
	}
}

// Stop stops the app and cancels the supervisor context. A front that exited or
// failed on its own keeps its status until the next Start.
func (s *Supervisor) Stop() {
	s.mu.Lock()
	cancel := s.supCancel
	s.supCancel, s.supCtx = nil, nil
	s.run = nil
	gen := s.cur
	s.mu.Unlock()
	s.stopGeneration(gen, cancel)
}

func (s *Supervisor) stopGeneration(gen []*managed, cancel context.CancelFunc) {
	var toStop []*managed
	s.mu.Lock()
	for _, m := range gen {
		if m.alive && !m.stopping {
			m.stopping, m.state, m.errMsg = true, StateStopping, ""
			toStop = append(toStop, m)
		}
		m.markGone()
	}
	s.mu.Unlock()
	s.publish()

	var wg sync.WaitGroup
	for _, m := range toStop {
		wg.Add(1)
		go func(m *managed) { defer wg.Done(); _ = m.r.Stop() }(m)
	}
	wg.Wait()
	if cancel != nil {
		cancel() // catches anything that missed the graceful stop
	}
	for _, m := range toStop {
		select {
		case <-m.finished:
		case <-time.After(5 * time.Second):
			s.mu.Lock()
			m.alive, m.state = false, StateStopped
			s.mu.Unlock()
		}
	}
	if s.cfg.OnStopped != nil {
		s.cfg.OnStopped()
	}
	s.publish()
}

// Restart stops then starts; the new children get a fresh supervisor context.
func (s *Supervisor) Restart(setupCtx context.Context) error {
	s.Stop()
	return s.Start(setupCtx)
}

// watch records the exit of m.
func (s *Supervisor) watch(m *managed) {
	<-m.r.Done()
	code := m.r.ExitCode()
	s.mu.Lock()
	m.alive, m.exited, m.exitCode = false, true, code
	switch {
	case m.stopping:
		m.state = StateStopped
	case m.state != StateFailed:
		m.state = StateExited
	}
	m.markGone()
	close(m.finished)
	s.mu.Unlock()
	s.publish()
}

// probeLoop polls m's port until ready, timeout, exit or cancel.
func (s *Supervisor) probeLoop(ctx context.Context, m *managed) {
	timeout := time.NewTimer(s.cfg.ReadyTimeout)
	defer timeout.Stop()
	tick := time.NewTicker(s.cfg.ProbeInterval)
	defer tick.Stop()
	for {
		if m.probe(ctx, m.probeAt()) {
			s.mu.Lock()
			changed := m.state == StateStarting
			if changed {
				m.state = StateReady
				m.markReady()
			}
			s.mu.Unlock()
			if changed {
				s.publish()
			}
			return
		}
		select {
		case <-ctx.Done():
			return
		case <-m.r.Done():
			return
		case <-timeout.C:
			s.mu.Lock()
			changed := m.state == StateStarting
			if changed {
				m.state = StateFailed
				m.errMsg = fmt.Sprintf("not ready on 127.0.0.1:%d after %s", m.probeAt(), s.cfg.ReadyTimeout)
				m.markGone()
			}
			s.mu.Unlock()
			if changed {
				s.publish()
			}
			return
		case <-tick.C:
		}
	}
}

// openBrowser opens the app's URL once the React UI is ready.
func (s *Supervisor) openBrowser(ctx context.Context, gen []*managed, url string) {
	for _, m := range gen {
		if m.name != NameReact {
			continue
		}
		select {
		case <-m.ready:
		case <-m.gone:
			select {
			case <-m.ready:
			default:
				return
			}
		case <-ctx.Done():
			return
		}
		if err := s.cfg.Opener(url); err != nil {
			slog.Warn("could not open browser", "url", url, "err", err)
		}
		return
	}
}

// Statuses returns the current status of every process.
func (s *Supervisor) Statuses() []ProcessStatus {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.statusesLocked()
}

func (s *Supervisor) statusesLocked() []ProcessStatus {
	byName := map[string]*managed{}
	for _, m := range s.cur {
		byName[m.name] = m
	}
	out := make([]ProcessStatus, 0, 1)
	for _, name := range []string{NameReact} {
		m := byName[name]
		if m == nil {
			st := ProcessStatus{Name: name, State: StateStopped, Port: s.cfg.frontPort()}
			if s.cfg.NoReact {
				st.State, st.Port = StateDisabled, 0
			}
			out = append(out, st)
			continue
		}
		st := ProcessStatus{Name: m.name, Running: m.alive, State: m.state, Port: m.port}
		if pp, ok := m.r.(interface{ Pid() int }); ok && m.alive {
			st.PID = pp.Pid()
		}
		if m.exited && !m.stopping {
			code := m.exitCode
			st.ExitCode = &code
		}
		if m.state == StateFailed {
			st.Error = m.errMsg
		}
		if (m.state == StateExited || m.state == StateFailed) && m.r != nil {
			st.LogTail = tail(m.r.Lines(), logTailLines)
		}
		out = append(out, st)
	}
	return out
}

func tail(lines []string, n int) []string {
	if len(lines) > n {
		lines = lines[len(lines)-n:]
	}
	return append([]string(nil), lines...)
}

// SubscribeStatus returns a channel of JSON-encoded []ProcessStatus snapshots,
// sent on every state change, and a cancel function. The channel is buffered;
// a slow reader misses snapshots.
func (s *Supervisor) SubscribeStatus() (<-chan string, func()) {
	sub := &statusSub{ch: make(chan string, 16)}
	s.subMu.Lock()
	s.subs = append(s.subs, sub)
	s.subMu.Unlock()
	return sub.ch, func() {
		s.subMu.Lock()
		defer s.subMu.Unlock()
		for i, x := range s.subs {
			if x == sub {
				s.subs = append(s.subs[:i], s.subs[i+1:]...)
				close(sub.ch)
				return
			}
		}
	}
}

// publish fans the current status out. It must not be called with s.mu held.
func (s *Supervisor) publish() {
	b, _ := json.Marshal(s.Statuses())
	line := string(b)
	s.subMu.Lock()
	defer s.subMu.Unlock()
	for _, sub := range s.subs {
		select {
		case sub.ch <- line:
		default:
		}
	}
}

func (s *Supervisor) pubTLSLocked() bool {
	if s.pub != 0 {
		return s.pubTLS
	}
	return s.cfg.PublicTLS
}

func (s *Supervisor) publicPortLocked() int {
	if s.pub != 0 {
		return s.pub
	}
	return s.cfg.PublicPort
}

// AppLink returns the public URL when it answers, else "".
func (s *Supervisor) AppLink() string {
	s.mu.Lock()
	port := s.publicPortLocked()
	useTLS := s.pubTLSLocked()
	s.mu.Unlock()
	url := publicURLScheme(port, useTLS)
	client := &http.Client{Timeout: 500 * time.Millisecond}
	if useTLS {
		client.Transport = &http.Transport{TLSClientConfig: &tls.Config{InsecureSkipVerify: true}, DisableKeepAlives: true}
	}
	resp, err := client.Head(url)
	if err != nil {
		return ""
	}
	_ = resp.Body.Close()
	// The router answers 502 while the front is still starting; that is not a link yet.
	if resp.StatusCode < 200 || resp.StatusCode >= 400 {
		return ""
	}
	return url
}

// Running reports whether anything of the app is alive: the front, or the Go
// side alone (NoReact).
func (s *Supervisor) Running() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.aliveLocked()
}
