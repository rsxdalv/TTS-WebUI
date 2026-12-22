package react_ui_backend

// The routes of the Gradio client (package gradio).

import (
	"net/http"

	"github.com/rsxdalv/TTS-WebUI/core/react_ui_backend/gradio"
)

func init() {
	RegisterClaim(Claim{
		Switch:   "gradio",
		Patterns: []string{"/api/gradio/{name}", "GET " + gradio.ProgressPath},
		Handler:  func(d Deps) http.Handler { return gradio.NewRoute(gradioDeps(d)) },
	})
	RegisterClaim(Claim{
		Switch:   "gradio-file-proxy",
		Patterns: []string{"/api/gradio-file-proxy/{path...}"},
		Handler:  func(d Deps) http.Handler { return gradio.NewFileProxy(gradioDeps(d)) },
	})
}

func gradioDeps(d Deps) gradio.Deps {
	// d.Core may be nil: its do answers that there is no control API.
	return gradio.Deps{Root: d.Root, Auth: d.GradioAuth, Core: d.Core.do, Files: d.Files, Lookup: d.Lookup}
}
