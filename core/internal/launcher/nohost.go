package launcher

import (
	"fmt"
	"net/http"

	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/supervise"
)

// frontOnOtherPortPage answers "/" of the public port in the two-port layout
// (TTS_FRONT_IN_ROUTER=0), where the React UI has a port of its own.
func frontOnOtherPortPage() http.Handler {
	reactPort := supervise.DefaultReactPort
	if n, err := reactPortFromEnv(); err == nil && n != 0 {
		reactPort = n
	}
	link := fmt.Sprintf(`<a id="ui" href="#">Open the TTS WebUI</a><script>document.getElementById("ui").href = location.protocol + "//" + location.hostname + ":%d/"</script>`, reactPort)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		fmt.Fprintf(w, `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>TTS WebUI</title>
<style>body{font:16px system-ui,sans-serif;max-width:40rem;margin:3rem auto;padding:0 1rem;line-height:1.5}</style>
<h1>TTS WebUI</h1>
<p>%s</p>`, link)
	})
}
