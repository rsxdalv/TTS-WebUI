package react_ui_backend

// The engine page (D27, D31): opening it starts an installed own-venv engine and
// shows the engine's own Gradio page. This is the one process start that the public
// UI reaches, so the limits are in the control API (engines package): only a
// catalog engine that is installed starts, nothing else is reachable, and the
// route only starts, never stops, installs or reads logs. The front door's Origin
// check and the JSON content type below keep another site from calling it.
//
// The list has its own path (engine-list): a claim's bare prefix
// (/api/go-data/engines) is the static export's, not Go's.

import (
	"net/http"

	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/extprocs"
)

func init() {
	RegisterClaim(Claim{
		Switch: "core-engines",
		Patterns: []string{
			"GET /api/go-data/engine-list",
			"GET /api/go-data/engines/{pkg}",
			"POST /api/go-data/engines/{pkg}/open",
		},
		Handler: func(d Deps) http.Handler { return newEngines(d.Core) },
	})
}

func newEngines(core *Core) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		method, path := http.MethodGet, "/api/engines/"
		if pkg := r.PathValue("pkg"); pkg != "" {
			if extprocs.ValidatePackage(pkg) != nil {
				writeAPIError(w, http.StatusBadRequest, "invalid package name")
				return
			}
			path += pkg
			if r.Method == http.MethodPost {
				if !requireJSON(w, r) {
					return
				}
				method, path = http.MethodPost, path+"/open"
			}
			// ?variant=shim: the same engine without Gradio (a second process, see extprocs.VariantShim)
			if variant := r.URL.Query().Get("variant"); variant != "" {
				if extprocs.ValidateVariant(variant) != nil {
					writeAPIError(w, http.StatusBadRequest, "invalid variant")
					return
				}
				path += "?variant=" + variant
			}
		}
		resp, err := core.do(r.Context(), method, path, nil, "")
		if err != nil {
			coreError(w, err)
			return
		}
		relay(w, resp)
	})
}
