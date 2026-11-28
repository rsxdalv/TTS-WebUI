package launcher

import (
	"fmt"
	"html"
	"net/http"

	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/supervise"
)

// noHostPage answers the Gradio address of the public port while there is no
// Gradio host: it says why and links to the React UI, which runs without it.
// With frontAtRoot the React UI is "/" of the same port (the page itself sits
// under the Gradio prefix); otherwise it is on its own port (TTS_FRONT_IN_ROUTER=0).
func noHostPage(detail string, frontAtRoot bool) http.Handler {
	link := `<a id="ui" href="/">Open the TTS WebUI</a>`
	if !frontAtRoot {
		reactPort := supervise.DefaultReactPort
		if n, err := reactPortFromEnv(); err == nil && n != 0 {
			reactPort = n
		}
		link = fmt.Sprintf(`<a id="ui" href="#">Open the TTS WebUI</a><script>document.getElementById("ui").href = location.protocol + "//" + location.hostname + ":%d/"</script>`, reactPort)
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		fmt.Fprintf(w, `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>TTS WebUI</title>
<style>body{font:16px system-ui,sans-serif;max-width:40rem;margin:3rem auto;padding:0 1rem;line-height:1.5}</style>
<h1>The Gradio pages are not installed</h1>
<p>%s</p>
<p>%s (it works without them). The Gradio host is installed from the launcher's Extensions page.</p>`,
			html.EscapeString(detail), link)
	})
}
