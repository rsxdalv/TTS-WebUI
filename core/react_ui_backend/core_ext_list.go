package react_ui_backend

// The extension list, read only, so the Installed pages show the same thing on both ports. Installing, removing,
// enabling and disabling are not here: they are the launcher's own routes (/api/ext/*), on the control port. The list
// names what is installed on this computer, so only a client on it gets it.

import "net/http"

const extListRoute = "GET /api/go-data/ext/list"

func init() {
	RegisterClaim(Claim{
		Switch:    "core-ext-list",
		Patterns:  []string{extListRoute},
		LocalOnly: []string{extListRoute},
		Handler: func(d Deps) http.Handler {
			return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				// no time limit: the first list asks pip what is installed, which can be slow
				resp, err := d.Core.doRun(r.Context(), http.MethodGet, "/api/ext-list", nil, "")
				if err != nil {
					coreError(w, err)
					return
				}
				relay(w, resp)
			})
		},
	})
}
