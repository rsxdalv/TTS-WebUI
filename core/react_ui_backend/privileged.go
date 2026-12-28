package react_ui_backend

// Privileged routes, and the control port.
//
// Two ports serve the same UI. The normal port (7770) is what everyone uses; the
// control port (7999 by default) is the one that may do what changes the
// machine: install and remove extensions, start and stop their processes, change
// the server settings. They are separate origins, so a script in an extension
// page on the normal port cannot reach the control port's API, and the control
// port can listen on this computer only while the normal one is open to the
// network. Both are Settings > Server settings choices, on by default:
//
//   - the control port listens on this computer only (proxy.control_loopback_only),
//   - the normal port refuses the privileged routes (proxy.block_privileged_on_main).
//
// A claim names its routes in two tiers (Claim.Privileged, Claim.LocalOnly) and
// this file wraps them by what the server it is mounted on was told to be
// (Config.Privileged):
//
//	             Privileged routes        LocalOnly routes
//	  Open       any client               any client       (the control port)
//	  Blocked    refused, with the        this computer
//	             control port's number    only             (the normal port)
//	  Local      this computer only       this computer only (no control port)
//
// "This computer only" is a loopback Host name and a loopback TCP peer. The name
// alone proved nothing in LAN mode: the front accepts the machine's LAN
// addresses as Host names there, and a peer can send "Host: 127.0.0.1" itself.
// The router mounts this handler in process, so RemoteAddr is the real peer.
// TTS_GO_PRIVILEGED_REMOTE=1 lifts the peer condition for installs where the
// user is local but the peer never is (Docker with a published port).
//
// Open has no condition of its own: the control port's reach is the bind
// address (loopback unless Settings says otherwise) and the front's Host and
// Origin guards. Turning "this computer only" off there gives every device that
// can reach the port the installer's power (SECURITY-NOTES.md, rule 4).

import (
	"net"
	"net/http"
	"net/netip"
	"strconv"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/loopback"
	"github.com/rsxdalv/TTS-WebUI/core/internal/share"
)

// PrivilegedMode is how a server treats the privileged routes (Config.Privileged).
type PrivilegedMode int

const (
	// PrivilegedLocal: only a client on this computer. The zero value, and what a
	// server without a control port does.
	PrivilegedLocal PrivilegedMode = iota
	// PrivilegedOpen: the control port.
	PrivilegedOpen
	// PrivilegedBlocked: the normal port while a control port exists and the
	// block is on.
	PrivilegedBlocked
)

func (m PrivilegedMode) String() string {
	switch m {
	case PrivilegedOpen:
		return "open"
	case PrivilegedBlocked:
		return "blocked"
	}
	return "local"
}

// DefaultControlPort is the control port of an install that does not say.
const DefaultControlPort = 7999

// privilegedRemoteEnv is the Docker opt-out described above.
const privilegedRemoteEnv = "TTS_GO_PRIVILEGED_REMOTE"

// loopbackPeer reports whether remoteAddr ("ip:port") is this computer.
func loopbackPeer(remoteAddr string) bool {
	if ap, err := netip.ParseAddrPort(remoteAddr); err == nil {
		return ap.Addr().Unmap().IsLoopback()
	}
	host, _, err := net.SplitHostPort(remoteAddr)
	if err != nil {
		return false
	}
	addr, err := netip.ParseAddr(strings.Trim(host, "[]"))
	return err == nil && addr.Unmap().IsLoopback()
}

func envOn(v string) bool {
	switch strings.ToLower(strings.TrimSpace(v)) {
	case "1", "true", "yes", "on":
		return true
	}
	return false
}

// guards wraps the two tiers for one server.
type guards struct {
	mode        PrivilegedMode
	controlPort int
	allowRemote bool
}

func newGuards(mode PrivilegedMode, controlPort int, lookup func(string) string) guards {
	return guards{mode: mode, controlPort: controlPort, allowRemote: lookup != nil && envOn(lookup(privilegedRemoteEnv))}
}

// thisComputer reports whether the request was addressed to a loopback name by
// a client on this computer.
func (g guards) thisComputer(r *http.Request) bool {
	if share.IsVisitor(r.Context()) {
		return false
	}
	return loopback.Host(r.Host) && (g.allowRemote || loopbackPeer(r.RemoteAddr))
}

const localOnlyText = "this action is only available on this computer (open the app on localhost), not over the network"

const visitorText = "this action is not available through a share link"

// refuseVisitors keeps share-link visitors out of a guarded route in every mode,
// TTS_GO_PRIVILEGED_REMOTE included.
func refuseVisitors(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if share.IsVisitor(r.Context()) {
			writeAPIError(w, http.StatusForbidden, visitorText)
			return
		}
		next.ServeHTTP(w, r)
	})
}

// localOnly guards a LocalOnly route.
func (g guards) localOnly(next http.Handler) http.Handler {
	if g.mode == PrivilegedOpen {
		return refuseVisitors(next)
	}
	return refuseVisitors(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !g.thisComputer(r) {
			writeAPIError(w, http.StatusForbidden, localOnlyText)
			return
		}
		next.ServeHTTP(w, r)
	}))
}

// privileged guards a Privileged route.
func (g guards) privileged(next http.Handler) http.Handler {
	switch g.mode {
	case PrivilegedOpen:
		return refuseVisitors(next)
	case PrivilegedBlocked:
		return refuseVisitors(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			writeJSONStatus(w, http.StatusForbidden, map[string]any{
				"error": "this is the normal port: installing extensions and changing the server settings are done on the control port (" +
					controlHost(r.Host, g.controlPort) + "); Settings > Server settings on the control port can turn this block off",
				"blocked":      true,
				"control_port": g.controlPort,
			})
		}))
	}
	return g.localOnly(next)
}

// controlHost is the host:port of the control port as the browser addressed this one.
func controlHost(hostport string, port int) string {
	host, _, err := net.SplitHostPort(hostport)
	if err != nil || host == "" {
		host = "127.0.0.1"
	}
	if strings.Contains(host, ":") {
		host = "[" + host + "]"
	}
	return host + ":" + strconv.Itoa(port)
}

func init() {
	RegisterClaim(Claim{
		Switch:   "core-privileges",
		Patterns: []string{"GET /api/go-data/privileges"},
		Handler:  func(d Deps) http.Handler { return newPrivilegesInfo(d) },
	})
}

// privilegesInfo is what the page asks to know whether to offer the privileged
// pages here or point to the control port.
type privilegesInfo struct {
	// Mode is "open" (this is the control port), "blocked" (the normal port with
	// the block on) or "local" (no control port).
	Mode string `json:"mode"`
	// Allowed: privileged actions work from this page, for this client.
	Allowed bool `json:"allowed"`
	// ControlPort is where the control port is, 0 when there is none.
	ControlPort int `json:"control_port"`
	// Visitor: the page was opened through a share link.
	Visitor bool `json:"visitor,omitempty"`
}

func newPrivilegesInfo(d Deps) http.Handler {
	g := newGuards(d.Privileged, d.ControlPort, d.Lookup)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if share.IsVisitor(r.Context()) {
			// No control port to point to: a visitor cannot reach it.
			writeJSONStatus(w, http.StatusOK, privilegesInfo{Mode: PrivilegedBlocked.String(), Visitor: true})
			return
		}
		allowed := false
		switch d.Privileged {
		case PrivilegedOpen:
			allowed = true
		case PrivilegedLocal:
			allowed = g.thisComputer(r)
		}
		writeJSONStatus(w, http.StatusOK, privilegesInfo{Mode: d.Privileged.String(), Allowed: allowed, ControlPort: d.ControlPort})
	})
}
