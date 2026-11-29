package supervise

// The app is the Go side (router, control API, services) and the React UI front.
// The tests use a fake Go side: a loopback server standing in for the control API.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/system"
)

type opened struct {
	mu   sync.Mutex
	urls []string
}

func (o *opened) open(u string) error {
	o.mu.Lock()
	o.urls = append(o.urls, u)
	o.mu.Unlock()
	return nil
}

func (o *opened) get() []string {
	o.mu.Lock()
	defer o.mu.Unlock()
	return append([]string(nil), o.urls...)
}

type env struct {
	root       paths.Root
	publicPort int
	reactPort  int
	op         *opened
}

func tmpPort(t *testing.T) int {
	t.Helper()
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	p := l.Addr().(*net.TCPAddr).Port
	l.Close()
	return p
}

// sideProbe is a fake Go side.
type sideProbe struct {
	created, closed atomic.Int32
	mu              sync.Mutex
	urls            []string
}

func (p *sideProbe) start(platform.Platform) (*GoSide, error) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(200) }))
	p.created.Add(1)
	p.mu.Lock()
	p.urls = append(p.urls, srv.URL)
	p.mu.Unlock()
	return &GoSide{CoreURL: srv.URL, CoreToken: "t", Close: func() { p.closed.Add(1); srv.Close() }}, nil
}

func (p *sideProbe) answers() bool {
	p.mu.Lock()
	url := p.urls[len(p.urls)-1]
	p.mu.Unlock()
	resp, err := http.Get(url)
	if err != nil {
		return false
	}
	_ = resp.Body.Close()
	return resp.StatusCode == 200
}

// newSup builds a Supervisor on a temp root.
func newSup(t *testing.T, mutate func(*Config)) (*Supervisor, *env) {
	t.Helper()
	root, err := paths.New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	e := &env{root: root, publicPort: tmpPort(t), reactPort: tmpPort(t), op: &opened{}}
	cfg := Config{
		Root:          root,
		PublicPort:    e.publicPort,
		ReactPort:     e.reactPort,
		Platform:      system.New(system.Options{Root: root}),
		Opener:        e.op.open,
		ProbeInterval: 20 * time.Millisecond,
		ReadyTimeout:  20 * time.Second,
	}
	if mutate != nil {
		mutate(&cfg)
	}
	s, err := New(cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(s.Stop)
	return s, e
}

func status(s *Supervisor, name string) ProcessStatus {
	for _, st := range s.Statuses() {
		if st.Name == name {
			return st
		}
	}
	return ProcessStatus{}
}

func waitFor(t *testing.T, s *Supervisor, what string, cond func() bool) {
	t.Helper()
	deadline := time.Now().Add(15 * time.Second)
	for time.Now().Before(deadline) {
		if cond() {
			return
		}
		time.Sleep(10 * time.Millisecond)
	}
	b, _ := json.Marshal(s.Statuses())
	t.Fatalf("timed out waiting for %s; statuses: %s", what, b)
}

func waitState(t *testing.T, s *Supervisor, name string, want State) {
	t.Helper()
	waitFor(t, s, name+" "+string(want), func() bool { return status(s, name).State == want })
}

func ctx() context.Context { return context.Background() }

func portOpen(port int) bool {
	c, err := net.DialTimeout("tcp", fmt.Sprintf("127.0.0.1:%d", port), 200*time.Millisecond)
	if err != nil {
		return false
	}
	_ = c.Close()
	return true
}

func TestReadyAndStatusShape(t *testing.T) {
	s, e := newSup(t, nil)
	if sts := s.Statuses(); len(sts) != 1 || sts[0].Name != NameReact || sts[0].State != StateStopped || sts[0].Port != e.reactPort {
		t.Fatalf("before Start: %+v", sts)
	}
	if err := s.Start(ctx()); err != nil {
		t.Fatal(err)
	}
	waitState(t, s, NameReact, StateReady)
	// The Go front is not a program: it is running with no process id.
	if st := status(s, NameReact); !st.Running || st.PID != 0 {
		t.Errorf("react status %+v: want running with no process id", st)
	}
	if err := s.Start(ctx()); !errors.Is(err, ErrAlreadyRunning) {
		t.Errorf("a second Start: %v", err)
	}
	if !s.Running() {
		t.Error("Running is false while the front runs")
	}
}

func TestStartPartsRefusesUnknownAndGradio(t *testing.T) {
	s, _ := newSup(t, nil)
	for _, name := range []string{"nope", "gradio"} {
		if err := s.StartParts(ctx(), name); err == nil {
			t.Errorf("part %q was accepted", name)
		}
	}
}

func TestConfigValidation(t *testing.T) {
	if _, err := New(Config{}); err == nil {
		t.Error("no Root was accepted")
	}
	root, _ := paths.New(t.TempDir())
	if _, err := New(Config{Root: root, PublicPort: 7000, ReactPort: 7000}); err == nil {
		t.Error("equal ports were accepted")
	}
	if _, err := New(Config{Root: root, PublicPort: 70000}); err == nil {
		t.Error("a port out of range was accepted")
	}
}

func TestReactIsServedByTheGoFront(t *testing.T) {
	s, e := newSup(t, nil)
	if err := s.Start(ctx()); err != nil {
		t.Fatal(err)
	}
	waitState(t, s, NameReact, StateReady)
	s.Stop()
	if st := status(s, NameReact); st.Running {
		t.Errorf("react still running after Stop: %+v", st)
	}
	if portOpen(e.reactPort) {
		t.Error("the React port still accepts connections after Stop")
	}
}

// The Go side is held for the whole run and closed once, by Stop.
func TestGoSideIsHeldUntilStop(t *testing.T) {
	p := &sideProbe{}
	s, _ := newSup(t, func(c *Config) { c.StartGoSide = p.start })
	if err := s.Start(ctx()); err != nil {
		t.Fatal(err)
	}
	waitState(t, s, NameReact, StateReady)
	if !p.answers() || p.closed.Load() != 0 {
		t.Fatalf("the Go side must stay up: answers=%v closed=%d", p.answers(), p.closed.Load())
	}
	s.Stop()
	if p.closed.Load() != 1 {
		t.Fatalf("Stop must close the Go side once, closed=%d", p.closed.Load())
	}
}

// NoReact is the Go side alone: it counts as running, and a second Start says so.
func TestNoReactRunsTheGoSideAlone(t *testing.T) {
	p := &sideProbe{}
	s, _ := newSup(t, func(c *Config) { c.NoReact = true; c.StartGoSide = p.start })
	if err := s.Start(ctx()); err != nil {
		t.Fatal(err)
	}
	if st := status(s, NameReact); st.State != StateDisabled {
		t.Fatalf("react: %+v", st)
	}
	if !s.Running() || !p.answers() {
		t.Fatalf("running=%v answers=%v", s.Running(), p.answers())
	}
	if err := s.Start(ctx()); !errors.Is(err, ErrAlreadyRunning) {
		t.Fatalf("second Start: %v", err)
	}
	s.Stop()
	if s.Running() || p.closed.Load() != 1 {
		t.Fatalf("after Stop: running=%v closed=%d", s.Running(), p.closed.Load())
	}
}

func TestHooksPrepareAndRecord(t *testing.T) {
	boom := errors.New("bad switch")
	s, _ := newSup(t, func(c *Config) {
		c.Prepare = func(context.Context) (Plan, error) { return Plan{}, boom }
	})
	if err := s.Start(ctx()); !errors.Is(err, boom) {
		t.Fatalf("Start = %v, want %v", err, boom)
	}
	if s.Running() {
		t.Fatal("started after Prepare failed")
	}

	var closed, started, stopped atomic.Int32
	var refs []ProcRef
	s2, _ := newSup(t, func(c *Config) {
		c.StartGoSide = func(platform.Platform) (*GoSide, error) {
			return &GoSide{Close: func() { closed.Add(1) }}, nil
		}
		c.OnStarted = func(r []ProcRef) { refs = r; started.Add(1) }
		c.OnStopped = func() { stopped.Add(1) }
	})
	if err := s2.Start(ctx()); err != nil {
		t.Fatal(err)
	}
	waitState(t, s2, NameReact, StateReady)
	if started.Load() != 1 {
		t.Fatalf("OnStarted calls=%d refs=%v", started.Load(), refs)
	}
	s2.Stop()
	if closed.Load() != 1 || stopped.Load() != 1 {
		t.Fatalf("closed=%d stopped=%d, want 1 and 1", closed.Load(), stopped.Load())
	}
}

func TestSideStartErrorStopsStart(t *testing.T) {
	s, _ := newSup(t, func(c *Config) {
		c.StartGoSide = func(platform.Platform) (*GoSide, error) { return nil, errors.New("port taken") }
	})
	if err := s.Start(ctx()); err == nil {
		t.Fatal("expected an error")
	}
	if s.Running() {
		t.Fatal("started")
	}
}

func TestPrepareFrontErrorStopsStart(t *testing.T) {
	boom := errors.New("build failed")
	p := &sideProbe{}
	s, _ := newSup(t, func(c *Config) {
		c.StartGoSide = p.start
		c.PrepareFront = func(context.Context, Plan) error { return boom }
	})
	if err := s.Start(ctx()); !errors.Is(err, boom) {
		t.Fatalf("Start = %v, want %v", err, boom)
	}
	if p.created.Load() != 0 {
		t.Error("the Go side started although the front could not be prepared")
	}
}

// The browser opens once, when the front is ready; OpenBrowser comes from the config or the plan.
func TestBrowserOpensOnceWhenReady(t *testing.T) {
	on := true
	s, e := newSup(t, func(c *Config) {
		c.Prepare = func(context.Context) (Plan, error) { return Plan{OpenBrowser: &on}, nil }
	})
	if err := s.Start(ctx()); err != nil {
		t.Fatal(err)
	}
	waitFor(t, s, "the browser to open", func() bool { return len(e.op.get()) > 0 })
	time.Sleep(100 * time.Millisecond)
	if urls := e.op.get(); len(urls) != 1 || urls[0] != fmt.Sprintf("http://127.0.0.1:%d", e.reactPort) {
		t.Fatalf("opened %v", urls)
	}

	s2, e2 := newSup(t, nil)
	if err := s2.Start(ctx()); err != nil {
		t.Fatal(err)
	}
	waitState(t, s2, NameReact, StateReady)
	time.Sleep(100 * time.Millisecond)
	if urls := e2.op.get(); len(urls) != 0 {
		t.Fatalf("opened %v with OpenBrowser off", urls)
	}
}

func TestStopRestartAndOwnedContext(t *testing.T) {
	s, _ := newSup(t, nil)
	setup, cancelSetup := context.WithCancel(ctx())
	if err := s.Start(setup); err != nil {
		t.Fatal(err)
	}
	cancelSetup() // an HTTP request ending must not kill the app
	waitState(t, s, NameReact, StateReady)
	time.Sleep(200 * time.Millisecond)
	if st := status(s, NameReact); !st.Running {
		t.Fatalf("app died with the setup context: %+v", st)
	}
	if err := s.Start(setup); err == nil {
		t.Error("Start with a cancelled context should fail")
	}
	if err := s.Restart(ctx()); err != nil {
		t.Fatal(err)
	}
	waitState(t, s, NameReact, StateReady)
	s.Stop()
	if st := status(s, NameReact); st.Running || st.State != StateStopped {
		t.Errorf("after Stop: %+v", st)
	}
	s.Stop() // idempotent
}

// StopPart on the React UI is Stop: the run is gone and a new Start works.
func TestStopPartIsStop(t *testing.T) {
	p := &sideProbe{}
	s, _ := newSup(t, func(c *Config) { c.StartGoSide = p.start })
	if err := s.Start(ctx()); err != nil {
		t.Fatal(err)
	}
	waitState(t, s, NameReact, StateReady)
	s.StopPart(NameReact)
	if s.Running() || p.closed.Load() != 1 {
		t.Fatalf("running=%v closed=%d", s.Running(), p.closed.Load())
	}
	if err := s.Start(ctx()); err != nil {
		t.Fatalf("Start after StopPart: %v", err)
	}
	waitState(t, s, NameReact, StateReady)
	if p.created.Load() != 2 {
		t.Fatalf("created=%d, want 2", p.created.Load())
	}
}

// Requests that arrive together (a double click, two pages) must not both start the run.
func TestConcurrentStartsDoNotCollide(t *testing.T) {
	s, _ := newSup(t, nil)
	var wg sync.WaitGroup
	errs := make([]error, 8)
	for i := range errs {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			errs[i] = s.StartParts(ctx(), NameReact)
		}(i)
	}
	wg.Wait()
	started := 0
	for _, err := range errs {
		switch {
		case err == nil:
			started++
		case errors.Is(err, ErrAlreadyRunning):
		default:
			t.Errorf("a concurrent start failed: %v", err)
		}
	}
	if started != 1 {
		t.Errorf("%d requests started the run, want 1", started)
	}
	waitState(t, s, NameReact, StateReady)
}

func TestSubscribeStatus(t *testing.T) {
	s, _ := newSup(t, nil)
	ch, cancel := s.SubscribeStatus()
	if err := s.Start(ctx()); err != nil {
		t.Fatal(err)
	}
	deadline := time.After(15 * time.Second)
	for {
		select {
		case msg := <-ch:
			var sts []ProcessStatus
			if err := json.Unmarshal([]byte(msg), &sts); err != nil || len(sts) != 1 {
				t.Fatalf("bad message %q: %v", msg, err)
			}
			if sts[0].State == StateReady {
				cancel()
				cancel() // second cancel is a no-op
				return
			}
		case <-deadline:
			t.Fatal("never saw the front ready in the stream")
		}
	}
}

func TestSubscribePublishRace(t *testing.T) {
	s, _ := newSup(t, nil)
	var wg sync.WaitGroup
	for i := 0; i < 8; i++ {
		wg.Add(2)
		go func() {
			defer wg.Done()
			for j := 0; j < 200; j++ {
				_, c := s.SubscribeStatus()
				c()
			}
		}()
		go func() {
			defer wg.Done()
			for j := 0; j < 200; j++ {
				s.publish()
			}
		}()
	}
	wg.Wait()
}

func TestAppLinkUsesConfiguredPort(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {}))
	defer srv.Close()
	port := srv.Listener.Addr().(*net.TCPAddr).Port
	root, _ := paths.New(t.TempDir())
	s, err := New(Config{Root: root, PublicPort: port, ReactPort: tmpPort(t)})
	if err != nil {
		t.Fatal(err)
	}
	if got, want := s.AppLink(), fmt.Sprintf("http://127.0.0.1:%d", port); got != want {
		t.Errorf("AppLink = %q, want %q", got, want)
	}
	srv.Close()
	if got := s.AppLink(); got != "" {
		t.Errorf("AppLink after close = %q", got)
	}
}

func TestAppLinkIgnoresProxyErrors(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		http.Error(w, "Proxy error: upstream unavailable", http.StatusBadGateway)
	}))
	defer srv.Close()
	port := srv.Listener.Addr().(*net.TCPAddr).Port
	root, _ := paths.New(t.TempDir())
	s, err := New(Config{Root: root, PublicPort: port, ReactPort: tmpPort(t)})
	if err != nil {
		t.Fatal(err)
	}
	if got := s.AppLink(); got != "" {
		t.Errorf("AppLink while the router answers 502 = %q, want empty", got)
	}
}
