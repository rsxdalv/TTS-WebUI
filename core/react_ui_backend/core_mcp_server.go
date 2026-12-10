package react_ui_backend

// The app's MCP server for other programs (Claude Desktop, an IDE, an agent): the same server the
// Assistant tab uses, over Streamable HTTP on a loopback listener of its own. See
// documentation/core-rewrite/MCP.md, "Over the network" (option a).
//
//	GET    /api/go-data/mcp-server          settings and status
//	PUT    /api/go-data/mcp-server          auto_start, port
//	POST   /api/go-data/mcp-server/token    makes a new token (the only time it is shown) and replaces the old one
//	DELETE /api/go-data/mcp-server/token    revokes it: nothing gets in until a new one is made
//	POST   /api/go-data/mcp-server/activate starts the listener
//	POST   /api/go-data/mcp-server/stop     stops it
//
// Security, the whole of it:
//   - Off by default. It starts only when the user turns it on (activate) or has asked for it to
//     start with the app (auto_start), and never without a token.
//   - 127.0.0.1 only. There is no host setting. From another machine the user makes their own
//     tunnel, which is their decision (MCP.md M5).
//   - A bearer token of 256 random bits, made here. Only its SHA-256 is saved (section mcp_server of
//     config.json), so the settings file and its backups open nothing; the token is shown once.
//     Replacing or revoking it works on the next request, without a restart.
//   - The routes that change anything are privileged (the control port, not the normal one: a script
//     of an add-on module cannot reach them), answer only a client on this computer, and need
//     JSON (the front door has already checked Host and Origin). A page on the LAN or in another
//     browser origin can neither start the listener nor read a token.
//   - One lock (mcpRunner.op) covers every read-change-save of the settings and every start, so a
//     replaced or revoked token cannot come back through a start that read the settings earlier.
//     Replacing the token restarts a running listener, which ends the sessions of the old one.
//   - A caller that is not the app's own page gets error texts without file paths or addresses,
//     and free-text parameters that look like a path or a URL are refused (internal/mcp).
//   - The listener checks Host (DNS rebinding) and refuses a cross-origin browser request, as
//     `tts-webui mcp --http` does (internal/mcp/http.go).
//   - The control API's token stays in this process: the tools reach it through coreControl and
//     a tool argument never names an address, a path or a token. No tool installs anything.
//   - Remote callers get no clip store: speech to text takes only audio the caller sends itself
//     (transcribe_audio), never a clip of this app's history.

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	sdk "github.com/modelcontextprotocol/go-sdk/mcp"

	"github.com/rsxdalv/TTS-WebUI/core/internal/mcp"
)

func init() {
	RegisterClaim(Claim{
		Switch: "core-mcp-server",
		Patterns: []string{
			"GET /api/go-data/mcp-server",
			"PUT /api/go-data/mcp-server",
			"POST /api/go-data/mcp-server/token",
			"DELETE /api/go-data/mcp-server/token",
			"POST /api/go-data/mcp-server/activate",
			"POST /api/go-data/mcp-server/stop",
		},
		// Opening a listener and making a secret are server settings: on the control port, like
		// the server settings themselves, so a script of an add-on module on the normal port
		// cannot do either. They are also this-computer-only (ServeHTTP).
		Privileged: []string{
			"PUT /api/go-data/mcp-server",
			"POST /api/go-data/mcp-server/token",
			"DELETE /api/go-data/mcp-server/token",
			"POST /api/go-data/mcp-server/activate",
			"POST /api/go-data/mcp-server/stop",
		},
		Handler: func(d Deps) http.Handler { return newMCPServerAPI(d) },
	})
}

const (
	mcpSection     = "mcp_server"
	mcpDefaultPort = 7779
	mcpMinPort     = 1024
)

// mcpConfig is the saved section with its defaults filled in.
type mcpConfig struct {
	AutoStart bool
	Port      int
	// Hash is the SHA-256 of the token; empty means no token (nothing can connect).
	Hash string
}

func mcpConfigOf(section map[string]json.RawMessage) mcpConfig {
	c := mcpConfig{Port: mcpDefaultPort}
	_ = json.Unmarshal(section["auto_start"], &c.AutoStart)
	var f float64
	if json.Unmarshal(section["port"], &f) == nil && f >= mcpMinPort && f <= 65535 && f == float64(int(f)) {
		c.Port = int(f)
	}
	_ = json.Unmarshal(section["token_sha256"], &c.Hash)
	return c
}

func (c mcpConfig) url() string { return "http://127.0.0.1:" + strconv.Itoa(c.Port) + "/mcp" }

// ---- the listener ----

// mcpRunner owns the listener. There is one per Core, so a restart of the app's front end (which
// builds new handlers on the same Core) finds the listener where it left it, and a Core that goes
// away takes it down.
type mcpRunner struct {
	core *Core

	// op serializes the operations that read the settings and then change the token or the
	// listener (settings changes, token changes, activate, auto start).
	op sync.Mutex

	mu    sync.Mutex
	d     Deps
	bound bool // d is set
	srv   *http.Server
	addr  string
	// failed is why the last start did not work, for the status. Never contains a token.
	failed string

	// hash is the current token hash, read on every request.
	hash atomic.Value
}

// mcpRunnerOf returns the Core's runner, making it on first use.
func mcpRunnerOf(c *Core) *mcpRunner {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.mcp == nil {
		r := &mcpRunner{core: c}
		r.hash.Store("")
		c.mcp = r
		c.watchers = append(c.watchers, r.coreChanged)
	}
	return c.mcp
}

// bind gives the runner what it needs to build a server, and starts the listener if the user asked
// for it to start with the app.
func (r *mcpRunner) bind(d Deps) {
	r.mu.Lock()
	r.d, r.bound = d, true
	r.mu.Unlock()
	if r.core.ready() {
		go r.autoStart()
	}
}

// coreChanged follows the control API: the listener goes with it, and comes back when it does.
func (r *mcpRunner) coreChanged(ready bool) {
	if !ready {
		r.stop()
		return
	}
	go r.autoStart()
}

func (r *mcpRunner) autoStart() {
	r.op.Lock()
	defer r.op.Unlock()
	r.mu.Lock()
	bound := r.bound
	r.mu.Unlock()
	if !bound {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	section, err := loadNamedSection(ctx, r.core, mcpSection)
	if err != nil {
		return
	}
	cfg := mcpConfigOf(section)
	if !cfg.AutoStart || cfg.Hash == "" {
		return
	}
	if err := r.start(cfg); err != nil {
		slog.Warn("the MCP server did not start with the app", "error", err)
	}
}

func (r *mcpRunner) running() (bool, string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.srv != nil, r.addr
}

func (r *mcpRunner) lastError() string {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.failed
}

// start opens the listener. It refuses to without a token, and only ever binds 127.0.0.1.
func (r *mcpRunner) start(cfg mcpConfig) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.srv != nil {
		return nil
	}
	if !r.bound {
		return errors.New("the app is not ready yet")
	}
	if len(cfg.Hash) != 64 {
		return errors.New("make a token first: nothing can connect without one")
	}
	r.hash.Store(cfg.Hash)
	addr := net.JoinHostPort("127.0.0.1", strconv.Itoa(cfg.Port))
	if err := mcp.CheckLoopback(addr); err != nil {
		return err
	}
	ln, err := net.Listen("tcp", addr)
	if err != nil {
		r.failed = fmt.Sprintf("port %d is not free; choose another", cfg.Port)
		return errors.New(r.failed)
	}
	d := r.d
	mux := http.NewServeMux()
	mux.Handle("/mcp", mcp.HandlerFor(
		func(*http.Request) *sdk.Server {
			ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
			defer cancel()
			srv, err := buildAppMCP(ctx, d, nil, true)
			if err != nil {
				return nil
			}
			return srv
		},
		func(token string) bool {
			h, _ := r.hash.Load().(string)
			return mcp.TokenMatches(h, token)
		}))
	srv := &http.Server{
		Handler:           mux,
		ReadHeaderTimeout: 10 * time.Second,
		IdleTimeout:       2 * time.Minute,
		MaxHeaderBytes:    16 << 10,
	}
	r.srv, r.addr, r.failed = srv, ln.Addr().String(), ""
	slog.Info("the MCP server is listening", "addr", r.addr)
	go func() {
		err := srv.Serve(ln)
		r.mu.Lock()
		defer r.mu.Unlock()
		if r.srv == srv {
			r.srv, r.addr = nil, ""
			if err != nil && !errors.Is(err, http.ErrServerClosed) {
				r.failed = "the listener stopped"
			}
		}
	}()
	return nil
}

func (r *mcpRunner) stop() {
	r.mu.Lock()
	srv := r.srv
	r.srv, r.addr = nil, ""
	r.mu.Unlock()
	if srv == nil {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	if srv.Shutdown(ctx) != nil {
		_ = srv.Close() // open streams of a run do not delay the stop
	}
	slog.Info("the MCP server stopped")
}

// buildAppMCP is this app's MCP server: the speech tools over the OpenAI-compatible API it runs
// and the three capability tools over every installed model (audio.cpp, ONNX, Python extensions).
// clips is the audio speech-to-text capabilities may name; nil means they are not offered. remote is
// a caller that is another program: its error texts are redacted.
func buildAppMCP(ctx context.Context, d Deps, clips mcp.Clips, remote bool) (*sdk.Server, error) {
	tts := apiConfigOf(map[string]json.RawMessage{})
	if s, err := loadNamedSection(ctx, d.Core, apiSection); err == nil {
		tts = apiConfigOf(s)
	}
	key, _ := newOpenAIAPI(d).(*openAIAPI).effectiveKey(tts)
	backend, err := mcp.NewBackend("http://" + tts.dial() + "/v1")
	if err != nil {
		return nil, errors.New("the speech API address is not valid")
	}
	return mcp.NewWith(backend.WithKey(key), mcp.Options{Clips: clips, Redact: remote, Providers: []mcp.Provider{
		mcp.AudioCPPProvider(coreControl{d.Core}),
		mcp.ONNXProvider(coreControl{d.Core}),
		mcp.PagesProvider(enginePages{root: d.Root, auth: d.GradioAuth, core: d.Core}),
	}}), nil
}

// ---- the routes ----

type mcpServerAPI struct {
	d      Deps
	runner *mcpRunner
}

func newMCPServerAPI(d Deps) http.Handler {
	if d.Core == nil {
		return http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			writeAPIError(w, http.StatusServiceUnavailable, errNoCore.Error())
		})
	}
	a := &mcpServerAPI{d: d, runner: mcpRunnerOf(d.Core)}
	a.runner.bind(d)
	return a
}

type mcpView struct {
	AutoStart bool   `json:"auto_start"`
	Port      int    `json:"port"`
	TokenSet  bool   `json:"token_set"`
	Running   bool   `json:"running"`
	URL       string `json:"url"`
	Error     string `json:"error,omitempty"`
}

func (a *mcpServerAPI) view(c mcpConfig) mcpView {
	running, addr := a.runner.running()
	v := mcpView{AutoStart: c.AutoStart, Port: c.Port, TokenSet: c.Hash != "", Running: running,
		URL: c.url(), Error: a.runner.lastError()}
	if _, p, err := net.SplitHostPort(addr); err == nil && running {
		v.URL = "http://127.0.0.1:" + p + "/mcp" // where it listens, which a saved port change has not moved yet
	}
	return v
}

func (a *mcpServerAPI) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if !thisMachine(r) {
		writeAPIError(w, http.StatusForbidden, "the MCP server can be set up only from the machine TTS WebUI runs on")
		return
	}
	switch r.Method + " " + r.URL.Path {
	case "GET /api/go-data/mcp-server":
		a.get(w, r)
	case "PUT /api/go-data/mcp-server":
		a.put(w, r)
	case "POST /api/go-data/mcp-server/token":
		a.newToken(w, r)
	case "DELETE /api/go-data/mcp-server/token":
		a.revoke(w, r)
	case "POST /api/go-data/mcp-server/activate":
		a.activate(w, r)
	case "POST /api/go-data/mcp-server/stop":
		a.runner.stop()
		a.get(w, r)
	default:
		http.NotFound(w, r)
	}
}

func (a *mcpServerAPI) section(w http.ResponseWriter, r *http.Request) (map[string]json.RawMessage, bool) {
	section, err := loadNamedSection(r.Context(), a.d.Core, mcpSection)
	if err != nil {
		coreError(w, err)
		return nil, false
	}
	return section, true
}

func (a *mcpServerAPI) save(w http.ResponseWriter, r *http.Request, section map[string]json.RawMessage) bool {
	if err := replaceNamed(a.d.Core, r, mcpSection, section); err != nil {
		if errors.Is(err, errCoreRefused) {
			writeAPIError(w, http.StatusBadGateway, "the settings could not be saved")
		} else {
			coreError(w, err)
		}
		return false
	}
	return true
}

func (a *mcpServerAPI) get(w http.ResponseWriter, r *http.Request) {
	section, ok := a.section(w, r)
	if !ok {
		return
	}
	writeJSONStatus(w, http.StatusOK, a.view(mcpConfigOf(section)))
}

type mcpPut struct {
	AutoStart *bool `json:"auto_start"`
	Port      *int  `json:"port"`
}

func (a *mcpServerAPI) put(w http.ResponseWriter, r *http.Request) {
	if !requireJSON(w, r) {
		return
	}
	a.runner.op.Lock()
	defer a.runner.op.Unlock()
	body, ok := readBody(w, r)
	if !ok {
		return
	}
	var in mcpPut
	dec := json.NewDecoder(bytes.NewReader(body))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&in); err != nil || dec.More() {
		writeAPIError(w, http.StatusBadRequest, "body must be one JSON object with known fields")
		return
	}
	if in.Port != nil {
		p := *in.Port
		if p < mcpMinPort || p > 65535 || p == PublicPort || p == a.d.ControlPort || p == apiDefaultPort {
			writeAPIError(w, http.StatusBadRequest, fmt.Sprintf("port must be between %d and 65535 and not one the app already uses", mcpMinPort))
			return
		}
	}
	section, ok := a.section(w, r)
	if !ok {
		return
	}
	set := func(k string, v any) {
		b, _ := json.Marshal(v)
		section[k] = b
	}
	if in.AutoStart != nil {
		set("auto_start", *in.AutoStart)
	}
	if in.Port != nil {
		set("port", *in.Port)
	}
	if !a.save(w, r, section) {
		return
	}
	writeJSONStatus(w, http.StatusOK, a.view(mcpConfigOf(section)))
}

// newToken replaces the token. The new one is in this answer and nowhere else; the old one stops
// working on its next request.
func (a *mcpServerAPI) newToken(w http.ResponseWriter, r *http.Request) {
	if !requireJSON(w, r) {
		return
	}
	a.runner.op.Lock()
	defer a.runner.op.Unlock()
	token, hash, err := mcp.NewToken()
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "could not make a token")
		return
	}
	section, ok := a.section(w, r)
	if !ok {
		return
	}
	b, _ := json.Marshal(hash)
	section["token_sha256"] = b
	if !a.save(w, r, section) {
		return
	}
	a.runner.hash.Store(hash)
	// A running listener starts over: the sessions the old token opened end with it.
	if running, _ := a.runner.running(); running {
		a.runner.stop()
		if err := a.runner.start(mcpConfigOf(section)); err != nil {
			writeAPIError(w, http.StatusConflict, "the new token is saved, but the server could not start again: "+err.Error())
			return
		}
	}
	writeJSONStatus(w, http.StatusOK, map[string]any{"token": token, "status": a.view(mcpConfigOf(section))})
}

// revoke removes the token and closes the listener: with no token there is nothing to open it with.
func (a *mcpServerAPI) revoke(w http.ResponseWriter, r *http.Request) {
	a.runner.op.Lock()
	defer a.runner.op.Unlock()
	section, ok := a.section(w, r)
	if !ok {
		return
	}
	delete(section, "token_sha256")
	if !a.save(w, r, section) {
		return
	}
	a.runner.hash.Store("")
	a.runner.stop()
	writeJSONStatus(w, http.StatusOK, a.view(mcpConfigOf(section)))
}

func (a *mcpServerAPI) activate(w http.ResponseWriter, r *http.Request) {
	if !requireJSON(w, r) {
		return
	}
	a.runner.op.Lock()
	defer a.runner.op.Unlock()
	section, ok := a.section(w, r)
	if !ok {
		return
	}
	cfg := mcpConfigOf(section)
	if err := a.runner.start(cfg); err != nil {
		writeAPIError(w, http.StatusConflict, strings.TrimSpace(err.Error()))
		return
	}
	writeJSONStatus(w, http.StatusOK, a.view(cfg))
}
