package react_ui_backend

// The engine page's console: the last lines an own-venv engine printed (its start failures included: the import error that
// made "exited before ready (code 1)"). The control API has had this read all along (GET /api/extensions/<pkg>/logs); the
// engine route (core_engines.go) deliberately does not forward it, because output can hold paths, prompts and other things a
// page on the LAN should not read. So this is its own claim, answered to a client on this computer on either port and to anyone
// on the control port (LocalOnly), read only, and it takes nothing but a package name, a variant and a line count.

import (
	"net/http"
	"strconv"

	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/extprocs"
)

// engineLogMaxLines is the most lines one answer carries; the default is a screenful.
const (
	engineLogMaxLines     = 2000
	engineLogDefaultLines = 300
)

func init() {
	RegisterClaim(Claim{
		Switch:    "core-engine-logs",
		Patterns:  []string{"GET /api/go-data/engines/{pkg}/logs"},
		LocalOnly: []string{"GET /api/go-data/engines/{pkg}/logs"},
		Handler:   func(d Deps) http.Handler { return newEngineLogs(d.Core) },
	})
}

func newEngineLogs(core *Core) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		pkg := r.PathValue("pkg")
		if extprocs.ValidatePackage(pkg) != nil {
			writeAPIError(w, http.StatusBadRequest, "invalid package name")
			return
		}
		path := "/api/extensions/" + pkg + "/logs?tail="
		tail := engineLogDefaultLines
		if raw := r.URL.Query().Get("tail"); raw != "" {
			n, err := strconv.Atoi(raw)
			if err != nil || n < 0 {
				writeAPIError(w, http.StatusBadRequest, "invalid tail")
				return
			}
			tail = min(n, engineLogMaxLines)
		}
		path += strconv.Itoa(tail)
		if variant := r.URL.Query().Get("variant"); variant != "" {
			if extprocs.ValidateVariant(variant) != nil {
				writeAPIError(w, http.StatusBadRequest, "invalid variant")
				return
			}
			path += "&variant=" + variant
		}
		resp, err := core.do(r.Context(), http.MethodGet, path, nil, "")
		if err != nil {
			coreError(w, err)
			return
		}
		relay(w, resp)
	})
}
