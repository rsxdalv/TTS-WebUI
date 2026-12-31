package react_ui_backend

// The launcher has its own origin: install, update and restart live there. The
// page cannot guess its port, so it asks here (GET /api/go-data/launcher answers
// {launcherPort}) and links to the launcher's Extensions page. Read only; the
// answer comes from the control API. A share-link visitor cannot reach the
// launcher and is told no port, so the pages name it without a link.

import (
	"net/http"

	"github.com/rsxdalv/TTS-WebUI/core/internal/share"
)

func init() {
	RegisterClaim(Claim{
		Switch:   "core-launcher",
		Patterns: []string{"GET /api/go-data/launcher"},
		Handler:  func(d Deps) http.Handler { return newLauncherInfo(d.Core) },
	})
}

func newLauncherInfo(core *Core) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if share.IsVisitor(r.Context()) {
			writeJSONStatus(w, http.StatusOK, struct{}{})
			return
		}
		resp, err := core.do(r.Context(), http.MethodGet, "/api/launcher/info", nil, "")
		if err != nil {
			coreError(w, err)
			return
		}
		relay(w, resp)
	})
}
