package react_ui_backend

import (
	"fmt"
	"net"
	"net/http"
	"path"
	"slices"
	"strconv"
	"strings"
	"sync"

	"github.com/rsxdalv/TTS-WebUI/core/internal/share"
	"github.com/rsxdalv/TTS-WebUI/core/internal/switches"
	"github.com/rsxdalv/TTS-WebUI/core/react_ui_backend/gradio"
)

// claimsCookie tells pages which data claims are on (CONTRACTS.md section 7).
const claimsCookie = "tts-go-claims"

// Config describes one React UI server.
type Config struct {
	// Root is the absolute install root.
	Root string
	// Port is the public port.
	Port int
	// Routes says which claims are on.
	Routes switches.Set
	// LAN listens on every interface instead of loopback only, and accepts
	// this machine's addresses and AllowedHosts in the Host and Origin guards.
	LAN bool
	// AllowedHosts are extra host names accepted in LAN mode.
	AllowedHosts []string
	// Core is filled in by the launcher once its control API is up. May be nil.
	Core *Core
	// Privileged says how this server treats Claim.Privileged routes: the control
	// port is PrivilegedOpen, the normal port PrivilegedBlocked while the setting
	// says so, and anything else PrivilegedLocal (a client on this computer).
	Privileged PrivilegedMode
	// ControlPort is where the control port is (0: there is none), for the
	// message a blocked route answers with.
	ControlPort int
	// AllowNormalOnlyOnControl lets the control port (Privileged == PrivilegedOpen)
	// serve the Claim.NormalOnly routes. Off is the zero value on purpose: a caller
	// that says nothing keeps add-on modules off the control origin.
	AllowNormalOnlyOnControl bool
	// DevURL, when set, is a Vite dev server (such as http://127.0.0.1:3002) that
	// answers the app's pages and assets instead of frontend/out. The API routes
	// and uploads are still answered here.
	DevURL string
}

// handler is the front door for every request on the public port. Claimed
// routes answer here; everything else is the static export.
type handler struct {
	port     string
	origins  map[string]bool
	static   http.Handler
	mux      *http.ServeMux
	prefixes map[string]bool
	cookie   string
	lan      *lanHosts // nil unless LAN mode is on
}

// NewHandler returns the server's HTTP handler.
func NewHandler(cfg Config) (http.Handler, error) {
	if err := cfg.Routes.CheckRoutes(claimNames()); err != nil {
		return nil, err
	}
	static := newStaticExport(cfg.Root)
	if cfg.DevURL != "" {
		dev, err := newDevProxy(cfg.DevURL)
		if err != nil {
			return nil, err
		}
		static.dev = dev
	}

	port := strconv.Itoa(cfg.Port)
	h := &handler{
		port: port,
		origins: map[string]bool{
			"http://127.0.0.1:" + port: true,
			"http://localhost:" + port: true,
			"http://[::1]:" + port:     true,
		},
		static:   static,
		mux:      http.NewServeMux(),
		prefixes: map[string]bool{},
	}
	if cfg.LAN {
		h.lan = newLANHosts(cfg.AllowedHosts)
	}

	deps := newDeps(cfg.Root)
	files, err := gradio.NewFileModeSetting(cfg.Root, deps.Lookup)
	if err != nil {
		return nil, err
	}
	deps.Files = files
	deps.Core = cfg.Core
	deps.Privileged, deps.ControlPort = cfg.Privileged, cfg.ControlPort
	guards := newGuards(cfg.Privileged, cfg.ControlPort, deps.Lookup)
	var dataClaims []string
	for _, c := range registeredClaims() {
		if !cfg.Routes.Route(c.Switch) {
			continue
		}
		route := c.Handler(deps)
		for _, pattern := range c.Patterns {
			prefix, err := claimPrefix(pattern)
			if err != nil {
				return nil, err
			}
			if prefix != "" {
				h.prefixes[prefix] = true
			}
			switch {
			case slices.Contains(c.NormalOnly, pattern) && cfg.Privileged == PrivilegedOpen && !cfg.AllowNormalOnlyOnControl:
				h.mux.Handle(pattern, notOnControl(cfg.ControlPort))
			case slices.Contains(c.Privileged, pattern):
				h.mux.Handle(pattern, guards.privileged(route))
			case slices.Contains(c.LocalOnly, pattern):
				h.mux.Handle(pattern, guards.localOnly(route))
			default:
				h.mux.Handle(pattern, route)
			}
		}
		if strings.HasPrefix(c.Switch, "data-") {
			dataClaims = append(dataClaims, c.Switch)
		}
	}
	h.cookie = strings.Join(dataClaims, ".")
	return h, nil
}

// ServeHTTP applies the dispatch order in CONTRACTS.md section 5.
func (h *handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if share.IsVisitor(r.Context()) {
		r = h.asLocalName(r)
	}
	if !h.validHost(r.Host) {
		http.Error(w, "bad request: invalid Host", http.StatusBadRequest)
		return
	}
	if originChecked(r) && !h.validOrigin(r.Header.Get("Origin"), r) {
		http.Error(w, "forbidden: cross-origin request", http.StatusForbidden)
		return
	}
	h.setClaimsCookie(w, r)

	if h.goAnswers(r) {
		if _, pattern := h.mux.Handler(r); pattern != "" {
			h.mux.ServeHTTP(w, r)
			return
		}
	}
	h.static.ServeHTTP(w, r)
}

// asLocalName gives a share-link visitor's request the app's own Host and
// Origin. The share gate has already checked the public ones, and what is built
// from Host here (the URLs of result files) has to reach this app directly. The
// request stays a visitor's: its Host says nothing about where it came from.
func (h *handler) asLocalName(r *http.Request) *http.Request {
	v := r.Clone(r.Context())
	v.Host = "127.0.0.1:" + h.port
	if _, present := v.Header["Origin"]; present {
		v.Header.Set("Origin", "http://"+v.Host)
	}
	return v
}

// validHost is the DNS-rebinding guard.
func (h *handler) validHost(host string) bool {
	name, port, err := net.SplitHostPort(host)
	if err != nil || port != h.port {
		return false
	}
	if name == "127.0.0.1" || name == "::1" || strings.EqualFold(name, "localhost") {
		return true
	}
	return h.lan != nil && h.lan.accepts(name)
}

// originChecked reports whether a request must pass the Origin check.
func originChecked(r *http.Request) bool {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		return true
	}
	// Clean the path first, so a dot segment or a repeated slash cannot hide an
	// /api path from the check.
	p := path.Clean("/" + r.URL.Path)
	return p == "/api" || strings.HasPrefix(p, "/api/")
}

func (h *handler) validOrigin(origin string, r *http.Request) bool {
	if _, present := r.Header["Origin"]; !present {
		return true
	}
	if h.origins[origin] {
		return true
	}
	return h.lan != nil && h.lanOriginOK(origin)
}

// goAnswers reports whether a claim may answer this path. Anything else goes to
// the static export, so Go's mux never produces a redirect of its own.
func (h *handler) goAnswers(r *http.Request) bool {
	raw := r.URL.EscapedPath()
	decoded := r.URL.Path
	if !cleanSegments(raw) || !cleanSegments(decoded) {
		return false
	}
	lower := strings.ToLower(raw)
	if strings.Contains(lower, "%2f") || strings.Contains(lower, "%5c") {
		return false
	}
	if strings.ContainsAny(decoded, "\\\x00") {
		return false
	}
	return !h.prefixes[decoded]
}

// cleanSegments reports whether path has no empty, "." or ".." segment. A
// trailing slash counts as an empty segment.
func cleanSegments(path string) bool {
	rest, ok := strings.CutPrefix(path, "/")
	if !ok {
		return false
	}
	for _, segment := range strings.Split(rest, "/") {
		switch strings.ToLower(segment) {
		case "", ".", "..", "%2e", ".%2e", "%2e.", "%2e%2e":
			return false
		}
	}
	return true
}

// setClaimsCookie tells a loaded page which data claims Go answers.
func (h *handler) setClaimsCookie(w http.ResponseWriter, r *http.Request) {
	if r.Header.Get("Sec-Fetch-Dest") != "document" && !strings.Contains(r.Header.Get("Accept"), "text/html") {
		return
	}
	if h.cookie != "" {
		http.SetCookie(w, &http.Cookie{Name: claimsCookie, Value: h.cookie, Path: "/", SameSite: http.SameSiteStrictMode})
		return
	}
	if _, err := r.Cookie(claimsCookie); err == nil {
		http.SetCookie(w, &http.Cookie{Name: claimsCookie, Path: "/", MaxAge: -1, SameSite: http.SameSiteStrictMode})
	}
}

// Server is a running React UI server.
type Server struct {
	srv       *http.Server
	listeners []net.Listener
	closeOnce sync.Once
}

// Start binds the loopback addresses and serves until Close.
func Start(cfg Config) (*Server, error) { return StartWrapped(cfg, nil) }

// StartWrapped is Start with the front handed to wrap, which returns the handler
// to serve (the launcher adds its own API in front of the UI). A nil wrap serves
// the front as it is.
func StartWrapped(cfg Config, wrap func(front http.Handler) http.Handler) (*Server, error) {
	h, err := NewHandler(cfg)
	if err != nil {
		return nil, err
	}
	if wrap != nil {
		h = wrap(h)
	}
	listen := listenLoopback
	if cfg.LAN {
		listen = listenAll
	}
	listeners, err := listen(cfg.Port)
	if err != nil {
		return nil, err
	}
	s := &Server{srv: &http.Server{Handler: h}, listeners: listeners}
	for _, l := range listeners {
		go func(l net.Listener) { _ = s.srv.Serve(l) }(l)
	}
	return s, nil
}

// Addrs returns the addresses the server listens on.
func (s *Server) Addrs() []string {
	var addrs []string
	for _, l := range s.listeners {
		addrs = append(addrs, l.Addr().String())
	}
	return addrs
}

// Close stops listening and ends all connections. It is safe to call twice.
func (s *Server) Close() {
	s.closeOnce.Do(func() {
		_ = s.srv.Close()
		for _, l := range s.listeners {
			_ = l.Close()
		}
	})
}

// listenLoopback binds 127.0.0.1 and, where IPv6 exists, [::1]. It never binds
// all interfaces.
func listenLoopback(port int) ([]net.Listener, error) {
	v4, err := net.Listen("tcp4", net.JoinHostPort("127.0.0.1", strconv.Itoa(port)))
	if err != nil {
		return nil, fmt.Errorf("listening on port %d: %w", port, err)
	}
	listeners := []net.Listener{v4}

	probe, err := net.Listen("tcp6", "[::1]:0")
	if err != nil {
		return listeners, nil // this machine has no IPv6 loopback
	}
	_ = probe.Close()

	// With port 0 the v6 side must share the port the OS picked for v4.
	v6Port := v4.Addr().(*net.TCPAddr).Port
	v6, err := net.Listen("tcp6", net.JoinHostPort("::1", strconv.Itoa(v6Port)))
	if err != nil {
		_ = v4.Close()
		return nil, fmt.Errorf("listening on [::1]:%d: %w", v6Port, err)
	}
	return append(listeners, v6), nil
}
