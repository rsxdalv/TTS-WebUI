package react_ui_backend

// The routes of the extension pages and add-on modules (package extui).

import (
	"net/http"

	"github.com/rsxdalv/TTS-WebUI/core/react_ui_backend/extui"
)

func init() {
	RegisterClaim(Claim{
		Switch:   "ext-ui",
		Patterns: []string{"GET /ext-ui/manifest.json", "GET /ext-ui/files/{id}/{path...}", "GET /ext-ui/frames/{id}"},
		// Not on the control port, unless Settings says so (ext_modules_guard.go). A frame's HTML is only text, but it is
		// part of the same claim and follows the same rule.
		NormalOnly: []string{"GET /ext-ui/manifest.json", "GET /ext-ui/files/{id}/{path...}", "GET /ext-ui/frames/{id}"},
		Handler:    func(d Deps) http.Handler { return extui.NewModules(d.Root) },
	})
	RegisterClaim(Claim{
		Switch: "ext-ui-manage",
		Patterns: []string{
			"GET /api/go-data/add-ons",
			"POST /api/go-data/add-ons/install",
			"POST /api/go-data/add-ons/remove",
		},
		Privileged: []string{
			"POST /api/go-data/add-ons/install",
			"POST /api/go-data/add-ons/remove",
		},
		Handler: func(d Deps) http.Handler { return extui.NewModulesManage(d.Root) },
	})
	RegisterClaim(Claim{
		Switch:   "ext-page",
		Patterns: []string{"GET /ext-page/manifest.json", "GET /ext-page/files/{id}/{file}"},
		// An extension's page and its logic stay off the control port, like the add-on modules (ext_modules.go): not
		// served there unless Settings turns the block off (ext_modules_guard.go). The page's code is sandboxed, but one
		// rule for everything an extension brings is easier to hold.
		NormalOnly: []string{"GET /ext-page/manifest.json", "GET /ext-page/files/{id}/{file}"},
		Handler:    func(d Deps) http.Handler { return extui.NewPages(d.Root) },
	})
	RegisterClaim(Claim{
		Switch: "ext-page-manage",
		Patterns: []string{
			"GET /api/go-data/ext-pages",
			"POST /api/go-data/ext-pages/preview",
			"POST /api/go-data/ext-pages/install",
			"POST /api/go-data/ext-pages/remove",
		},
		Privileged: []string{
			"POST /api/go-data/ext-pages/preview",
			"POST /api/go-data/ext-pages/install",
			"POST /api/go-data/ext-pages/remove",
		},
		Handler: func(d Deps) http.Handler { return extui.NewPagesManage(d.Root) },
	})
}
