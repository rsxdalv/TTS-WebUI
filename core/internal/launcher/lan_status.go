package launcher

import (
	"encoding/json"
	"net/http"
	"os"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/appenv"
	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/supervise"
	"github.com/rsxdalv/TTS-WebUI/core/internal/switches"
	"github.com/rsxdalv/TTS-WebUI/core/react_ui_backend"
)

// lanStatus is what GET /api/app/lan answers.
type lanStatus struct {
	LAN     bool     `json:"lan"`
	Warning string   `json:"warning,omitempty"`
	URLs    []string `json:"urls,omitempty"`
}

// handleAppLAN tells the launcher web UI whether the React UI is reachable from
// the network (TTS_GO_PROXY_LISTEN=lan or config.json), with the same warning,
// URLs and "no password" the launcher logs on stderr, so the user sees it on the
// page too (R2-8). With an invalid switch value it reports no LAN: the app start
// then fails with that error and starts nothing. Without a React UI (--no-react)
// there is nothing to reach, so no LAN either.
func (l *Launcher) handleAppLAN() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var st lanStatus
		if sw, err := switches.Parse(os.LookupEnv); err == nil && !l.opts.noReact && applyProxyConfig(sw, l.root.Dir(), os.LookupEnv).ProxyLAN {
			port, tls := l.reactUIAddr()
			st = lanStatus{
				LAN:     true,
				Warning: react_ui_backend.LANWarning(port),
				URLs:    react_ui_backend.LANURLs(port),
			}
			if tls {
				st.Warning = strings.ReplaceAll(st.Warning, "http://", "https://")
				for i, u := range st.URLs {
					st.URLs[i] = strings.Replace(u, "http://", "https://", 1)
				}
			}
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(st)
	})
}

// reactUIAddr is the port a start of the app would serve the React UI on, and
// whether it serves HTTPS there, decided as superviseConfig decides them. In the
// normal layout that is the router's public port (config.json server_port, or
// 7770 under --docker); in the two-port one (TTS_FRONT_IN_ROUTER=0) it is the
// front's own port, which has no TLS.
func (l *Launcher) reactUIAddr() (port int, tls bool) {
	if !l.opts.frontInRouter() {
		if n, err := reactPortFromEnv(); err == nil && n != 0 {
			return n, false
		}
		return supervise.DefaultReactPort, false
	}
	c, err := appenv.LoadConfig(l.root.Dir())
	if err != nil {
		return supervise.DefaultPublicPort, false // the app start fails on this file
	}
	return appenv.PublicPortFor(c.Port, l.opts.flags()), c.SSL.Enabled()
}
