package share

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/procs"
)

// DefaultPort is the gate's loopback port. TTS_SHARE_PORT overrides it. It is
// fixed so that qURL sees the same target each time and does not collect one
// shared item per run.
const DefaultPort = 7771

// State is where sharing stands.
type State string

const (
	Off      State = "off"
	Starting State = "starting"
	On       State = "on"
	Stopping State = "stopping"
)

// LinkTTLs are the lifetimes a link can be made with. 24h is the longest qURL
// gives without an account.
var LinkTTLs = []string{"15m", "1h", "24h"}

var (
	ErrUnavailable  = errors.New("sharing needs the app to be running")
	ErrBusy         = errors.New("sharing is already on or changing")
	ErrNotOn        = errors.New("sharing is not on")
	ErrNotInstalled = errors.New("the qurl command-line tool is not installed")
	ErrBadTTL       = errors.New("a link lasts " + strings.Join(LinkTTLs, ", "))
)

// Status is what the settings page shows.
type Status struct {
	State     State `json:"state"`
	Available bool  `json:"available"`
	Installed bool  `json:"installed"`
	// Download is the qurl version turning sharing on would download: empty
	// when qurl is there, or when there is no release for this system.
	Download string `json:"download,omitempty"`
	// Notice is qURL's own terms notice, which it asks programs to pass on.
	Notice string `json:"notice,omitempty"`
	Error  string `json:"error,omitempty"`
}

// Link is one access link. It is a bearer secret: it is returned to the person
// who asked and not stored.
type Link struct {
	URL       string `json:"url"`
	ExpiresAt string `json:"expires_at,omitempty"`
	SingleUse bool   `json:"single_use"`
}

// Manager runs qurl for one app.
type Manager struct {
	// StartTimeout bounds the wait for qurl to report the share serving.
	StartTimeout time.Duration
	// Port is the gate's port; 0 picks a free one.
	Port int
	// Find locates a qurl the person installed.
	Find func() (string, error)
	// BaseURL and Assets are the release Install downloads.
	BaseURL string
	Assets  map[string]asset

	installing sync.Mutex

	mu       sync.Mutex
	upstream http.Handler
	root     string
	state    State
	run      *shareRun
	notice   string
	errMsg   string
}

// shareRun is one attempt at sharing, from Start to the end of Stop.
type shareRun struct {
	bin     string
	env     []string
	proc    *procs.Proc
	srv     *http.Server
	crid    string
	stopped chan struct{} // closed when the run has been cleaned up
}

// Default is the app's manager.
var Default = New()

// New returns a manager with the app's settings.
func New() *Manager {
	port := DefaultPort
	if p, err := strconv.Atoi(os.Getenv("TTS_SHARE_PORT")); err == nil && p > 0 && p < 65536 {
		port = p
	}
	return &Manager{StartTimeout: 90 * time.Second, Port: port, Find: FindBinary, BaseURL: releaseURL, Assets: assets, state: Off}
}

// FindBinary looks for qurl: TTS_QURL_BIN, the PATH, then where qURL's
// installer puts it.
func FindBinary() (string, error) {
	if p := os.Getenv("TTS_QURL_BIN"); p != "" {
		return exec.LookPath(p)
	}
	if p, err := exec.LookPath("qurl"); err == nil {
		return p, nil
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return "", ErrNotInstalled
	}
	name := "qurl"
	if runtime.GOOS == "windows" {
		name += ".exe"
	}
	p, err := exec.LookPath(filepath.Join(home, ".local", "bin", name))
	if err != nil {
		return "", ErrNotInstalled
	}
	return p, nil
}

// SetUpstream gives the manager the app to share; root is the install folder.
func (m *Manager) SetUpstream(upstream http.Handler, root string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.upstream, m.root = upstream, root
}

// Close stops sharing and forgets the app. Call it when the app stops.
func (m *Manager) Close() {
	m.mu.Lock()
	m.upstream = nil
	m.mu.Unlock()
	m.Stop()
}

// Status reports where sharing stands.
func (m *Manager) Status() Status {
	_, err := m.locate()
	download := ""
	if _, ok := m.Assets[runtime.GOOS+"/"+runtime.GOARCH]; ok && err != nil {
		download = Version
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	return Status{State: m.state, Available: m.upstream != nil, Installed: err == nil, Download: download, Notice: m.notice, Error: m.errMsg}
}

// childEnv leaves the app's secrets (HF_TOKEN and the like) out of what qurl is
// given. qURL's own settings pass.
func childEnv(env []string) []string {
	var out []string
	for _, kv := range env {
		name, _, _ := strings.Cut(kv, "=")
		upper := strings.ToUpper(name)
		secret := slices.ContainsFunc([]string{"TOKEN", "SECRET", "PASSWORD", "API_KEY", "GRADIO_AUTH"}, func(w string) bool {
			return strings.Contains(upper, w)
		})
		if !secret || strings.HasPrefix(upper, "QURL_") {
			out = append(out, kv)
		}
	}
	return out
}

// Start opens the gate and runs "qurl publish" for it. It returns once qurl is
// running; Status says when the share is serving.
func (m *Manager) Start() error {
	bin, err := m.locate()
	if err != nil {
		return ErrNotInstalled
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.upstream == nil {
		return ErrUnavailable
	}
	if m.state != Off {
		return ErrBusy
	}
	// A state folder of the app's own: qurl gets a device identity for this
	// install, apart from any qurl setup the person already has.
	stateDir, err := filepath.Abs(filepath.Join(m.root, "data", "qurl"))
	if err != nil {
		return err
	}
	if err := os.MkdirAll(stateDir, 0o700); err != nil {
		return fmt.Errorf("making the qurl state folder: %w", err)
	}
	ln, err := net.Listen("tcp4", net.JoinHostPort("127.0.0.1", strconv.Itoa(m.Port)))
	if err != nil {
		return fmt.Errorf("opening the share port (TTS_SHARE_PORT changes it): %w", err)
	}
	addr := ln.Addr().String()
	r := &shareRun{
		bin:     bin,
		env:     append(childEnv(os.Environ()), "QURL_CONNECTOR_STATE_DIR="+stateDir),
		proc:    &procs.Proc{},
		srv:     &http.Server{Handler: Gate(m.upstream, addr), ReadHeaderTimeout: 30 * time.Second},
		stopped: make(chan struct{}),
	}
	go func() { _ = r.srv.Serve(ln) }()
	// --foreground: the share is on only while this child process runs.
	args := []string{"publish", "http://" + addr, "--name", "TTS WebUI", "--foreground", "-o", "json"}
	if err := r.proc.Start(context.Background(), bin, args, m.root, r.env); err != nil {
		_ = r.srv.Close()
		return fmt.Errorf("starting qurl: %w", err)
	}
	m.state, m.run, m.errMsg, m.notice = Starting, r, "", ""
	go m.watch(r)
	return nil
}

type published struct {
	CRID        string `json:"crid"`
	TermsNotice string `json:"terms_notice"`
}

// parsePublished reads the JSON qurl prints once the share is serving.
func parsePublished(lines []string) (published, bool) {
	var out []string
	for _, l := range lines {
		if !strings.HasPrefix(l, "[stderr] ") {
			out = append(out, l)
		}
	}
	s := strings.Join(out, "\n")
	var p published
	i := strings.IndexByte(s, '{')
	if i < 0 || json.NewDecoder(strings.NewReader(s[i:])).Decode(&p) != nil || p.CRID == "" {
		return published{}, false
	}
	return p, true
}

// watch follows a run until qurl exits.
func (m *Manager) watch(r *shareRun) {
	tick := time.NewTicker(100 * time.Millisecond)
	defer tick.Stop()
	deadline := time.After(m.StartTimeout)
	serving := false
	for {
		select {
		case <-tick.C:
			if serving {
				continue
			}
			if p, ok := parsePublished(r.proc.Lines()); ok {
				serving = true
				deadline = nil
				m.mu.Lock()
				r.crid = p.CRID
				if m.run == r && m.state == Starting {
					m.state, m.notice = On, p.TermsNotice
				}
				m.mu.Unlock()
			}
		case <-deadline:
			m.end(r, "qURL did not report the share in time. "+lastError(r.proc.Lines()))
			return
		case <-r.proc.Done():
			m.end(r, "qURL stopped. "+lastError(r.proc.Lines()))
			return
		}
	}
}

// lastError picks the line of qurl's output that says what went wrong.
func lastError(lines []string) string {
	for _, l := range slices.Backward(lines) {
		if msg, ok := strings.CutPrefix(strings.TrimPrefix(l, "[stderr] "), "Error:"); ok {
			return strings.TrimSpace(msg)
		}
	}
	return ""
}

// Stop closes the gate, ends qurl and deletes the shared item, which ends every
// link made for it. It returns when that is done.
func (m *Manager) Stop() {
	m.mu.Lock()
	r := m.run
	m.mu.Unlock()
	if r != nil {
		m.end(r, "")
	}
}

// end cleans a run up once; later callers wait for the first.
func (m *Manager) end(r *shareRun, errMsg string) {
	m.mu.Lock()
	if m.run != r || m.state == Stopping {
		m.mu.Unlock()
		<-r.stopped
		return
	}
	m.state = Stopping
	m.mu.Unlock()

	// The gate first: visitors are cut off however long qurl takes.
	_ = r.srv.Close()
	_ = r.proc.Stop()

	m.mu.Lock()
	crid := r.crid
	m.mu.Unlock()
	if crid == "" {
		if p, ok := parsePublished(r.proc.Lines()); ok {
			crid = p.CRID
		}
	}
	if crid != "" {
		ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
		defer cancel()
		if _, err := runQURL(ctx, r, "delete", crid, "--yes", "-o", "json"); err != nil {
			errMsg = strings.TrimSpace(errMsg + " Sharing is off, but qURL could not delete the shared item (" + err.Error() +
				"). Links made for it can work again the next time you share.")
		}
	}

	m.mu.Lock()
	m.state, m.run, m.errMsg, m.notice = Off, nil, strings.TrimSpace(errMsg), ""
	m.mu.Unlock()
	close(r.stopped)
}

// Link makes a new access link that lasts ttl.
func (m *Manager) Link(ctx context.Context, ttl string) (Link, error) {
	if !slices.Contains(LinkTTLs, ttl) {
		return Link{}, ErrBadTTL
	}
	m.mu.Lock()
	r := m.run
	if m.state != On || r == nil {
		m.mu.Unlock()
		return Link{}, ErrNotOn
	}
	crid := r.crid
	m.mu.Unlock()
	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	out, err := runQURL(ctx, r, "share", crid, "--ttl", ttl, "-o", "json")
	if err != nil {
		return Link{}, err
	}
	var v struct {
		QURL      string `json:"qurl"`
		ExpiresAt string `json:"expires_at"`
		SingleUse bool   `json:"single_use"`
	}
	if json.Unmarshal(out, &v) != nil || v.QURL == "" {
		return Link{}, errors.New("qurl did not return a link")
	}
	return Link{URL: v.QURL, ExpiresAt: v.ExpiresAt, SingleUse: v.SingleUse}, nil
}

// runQURL runs one qurl command and returns its standard output.
func runQURL(ctx context.Context, r *shareRun, args ...string) ([]byte, error) {
	cmd := exec.CommandContext(ctx, r.bin, args...)
	cmd.Env = r.env
	var stdout, stderr bytes.Buffer
	cmd.Stdout, cmd.Stderr = &stdout, &stderr
	cmd.WaitDelay = 5 * time.Second
	if err := cmd.Run(); err != nil {
		if msg := lastError(strings.Split(stderr.String(), "\n")); msg != "" {
			return nil, errors.New(msg)
		}
		return nil, fmt.Errorf("qurl %s: %w", args[0], err)
	}
	return stdout.Bytes(), nil
}
