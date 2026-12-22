package launcher

import (
	"crypto/subtle"
	"net/http"

	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/extcatalog"
)

// coreExtListPath is the control API's read-only copy of the Extensions page's list. The UI's server relays it
// (react_ui_backend, GET /api/go-data/ext/list) so the Installed pages of the normal port show what the control
// port's show. Nothing that changes an extension is served with it: those stay on the launcher.
const coreExtListPath = "/api/ext-list"

// coreExtList answers that list from the running app's stores, to a caller with the control API's token.
func coreExtList(h *extHost, token string) http.Handler {
	list := extSource{
		root:    h.root,
		get:     func() (*extHost, error) { return h, nil },
		running: func() bool { return true }, // the control API is up only while the app is
	}.list()
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if subtle.ConstantTimeCompare([]byte(r.Header.Get(extcatalog.TokenHeader)), []byte(token)) != 1 {
			writeExtJSON(w, http.StatusForbidden, map[string]string{"error": "forbidden"})
			return
		}
		list.ServeHTTP(w, r)
	})
}
