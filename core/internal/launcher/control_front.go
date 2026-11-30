package launcher

import (
	"io"
	"log/slog"
	"net/http"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/server"
	"github.com/rsxdalv/TTS-WebUI/core/internal/switches"
	"github.com/rsxdalv/TTS-WebUI/core/react_ui_backend"
)

// launcherAPIPrefixes are the paths the launcher answers on the control port;
// everything else is the React UI and its API.
var launcherAPIPrefixes = []string{"/api/steps/", "/api/app/", "/api/launcher/", "/api/ext/", "/api/health"}

// StartControl starts the control port: the one listener of the launcher. It
// serves the React UI with the privileged routes open (a separate origin from
// the normal port, which is where extension pages run) and, in front of it, the
// launcher's own API (setup steps, start and stop of the app, restart, the
// Extensions page's calls) behind srv's token. The UI is served whether or not
// the app runs: its pages that need the app's control API answer 503 until a run
// is up, and the launcher's pages work from the start. It listens on this
// computer only unless config.json says proxy.control_loopback_only is false.
func (l *Launcher) StartControl(srv *server.Server, port int) (*react_ui_backend.Server, error) {
	sw, err := switches.FromEnv()
	if err != nil {
		return nil, err
	}
	pc := readProxyConfig(l.root.Dir())
	var hosts []string
	for _, raw := range pc.AllowedHosts {
		if h, ok := switches.ParseHost(raw); ok {
			hosts = append(hosts, h)
		}
	}
	cfg := react_ui_backend.Config{
		Root:         l.root.Dir(),
		Port:         port,
		Routes:       sw,
		LAN:          !pc.ControlLoopbackOnly,
		AllowedHosts: hosts,
		Core:         l.core,
		DevURL:       l.opts.frontDevURL,
		Privileged:   react_ui_backend.PrivilegedOpen,
		ControlPort:  port,
		// Add-on modules stay off this origin unless Server settings turns the block off.
		AllowNormalOnlyOnControl: !pc.BlockAddOns,
	}
	// A folder with the launcher and nothing else has no UI to serve yet.
	bootstrap := func() bool { return l.opts.frontDevURL == "" && !react_ui_backend.HasExport(l.root.Dir()) }
	front, err := react_ui_backend.StartWrapped(cfg, func(ui http.Handler) http.Handler {
		return controlMux(srv, ui, bootstrap)
	})
	if err != nil {
		return nil, err
	}
	if cfg.LAN {
		slog.Warn(react_ui_backend.LANWarning(port))
	}
	return front, nil
}

// controlMux sends the launcher's API paths to srv and the rest to the UI,
// giving every page the browser loads the token cookie srv's guard accepts.
// While bootstrap says there is no UI to serve (the React UI is in frontend/out,
// which the download brings), a page request gets the download page instead.
func controlMux(srv *server.Server, ui http.Handler, bootstrap func() bool) http.Handler {
	api := srv.Handler()
	mux := http.NewServeMux()
	for _, p := range launcherAPIPrefixes {
		mux.Handle(p, api)
	}
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if (r.Method == http.MethodGet || r.Method == http.MethodHead) && wantsDocument(r) {
			srv.SetTokenCookie(w, r)
			if bootstrap != nil && bootstrap() {
				w.Header().Set("Content-Type", "text/html; charset=utf-8")
				w.Header().Set("Cache-Control", "no-store")
				_, _ = io.WriteString(w, bootstrapPage)
				return
			}
		}
		ui.ServeHTTP(w, r)
	})
	return mux
}

// wantsDocument is a navigation to a page, not a script, image or API call.
func wantsDocument(r *http.Request) bool {
	if dest := r.Header.Get("Sec-Fetch-Dest"); dest != "" {
		return dest == "document" || dest == "iframe"
	}
	return strings.Contains(r.Header.Get("Accept"), "text/html")
}

// bootstrapPage is the whole UI of a folder that has only the launcher: it
// downloads the rest (the React UI included) and then loads it. Plain HTML, no
// build: it exists because nothing else can be served before the download.
const bootstrapPage = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>TTS WebUI: setup</title>
<style>
body{font:16px system-ui,sans-serif;max-width:40rem;margin:3rem auto;padding:0 1rem;line-height:1.5}
button{font:inherit;padding:.4rem 1rem}
pre{background:#111;color:#eee;padding:.75rem;border-radius:.4rem;max-height:20rem;overflow:auto;white-space:pre-wrap}
</style>
<h1>TTS WebUI</h1>
<p id="msg">The app's files are not in this folder yet.</p>
<p><button id="go">Download</button></p>
<pre id="log" hidden></pre>
<script>
const msg = document.getElementById("msg"), go = document.getElementById("go"), log = document.getElementById("log");
const post = (p) => fetch(p, {method: "POST", headers: {"Content-Type": "application/json"}, body: "{}"});
const steps = async () => (await fetch("/api/steps/status")).json();
async function watch() {
  for (;;) {
    let s;
    try { s = await steps(); } catch (e) { msg.textContent = String(e); return; }
    const d = s.find((x) => x.step === "download");
    if (d && d.done) { msg.textContent = "Downloaded. Loading the app..."; location.reload(); return; }
    if (!d || !d.running) { msg.textContent = "The download stopped before it finished. See the log, then try again."; go.disabled = false; return; }
    await new Promise((r) => setTimeout(r, 1500));
  }
}
go.onclick = async () => {
  go.disabled = true; log.hidden = false; msg.textContent = "Downloading...";
  const es = new EventSource("/api/steps/download/stream");
  es.onmessage = (e) => { log.textContent += e.data + String.fromCharCode(10); log.scrollTop = log.scrollHeight; };
  const r = await post("/api/steps/download");
  if (!r.ok) { msg.textContent = "Could not start the download: " + (await r.text()); go.disabled = false; return; }
  watch();
};
steps().then((s) => { const d = s.find((x) => x.step === "download"); if (d && d.running) { go.disabled = true; log.hidden = false; msg.textContent = "Downloading..."; watch(); } });
</script>`
