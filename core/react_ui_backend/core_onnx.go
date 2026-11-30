package react_ui_backend

// The onnx platform's routes (P8): the models it can run, the generate call, and
// the on-demand install and uninstall of models from the catalog.
// They forward to the control API (platform/onnx), which runs the program and
// saves the clip in outputs/. Cancelling the request (the browser's Cancel, or a
// closed tab) cancels the generation: the program is killed and nothing is saved.

import (
	"net/http"
	"strings"
)

func init() {
	RegisterClaim(Claim{
		Switch: "core-onnx",
		Patterns: []string{
			"GET /api/go-data/onnx/engines",
			"POST /api/go-data/onnx/speech",
			"POST /api/go-data/onnx/install",
			"POST /api/go-data/onnx/uninstall",
			"POST /api/go-data/onnx/uninstall-runtime",
			"POST /api/go-data/onnx/restore-runtime",
			// the live model catalog of the onnx platform (models, model, pin, files, facets)
			"GET /api/go-data/onnx/catalog/{path...}",
			"POST /api/go-data/onnx/catalog/refresh",
		},
		// An install can put a program on the machine (the engine it needs), so it is
		// done on the control port only; removing a model deletes files of this app's
		// own folder, like the other local-only actions.
		Privileged: []string{"POST /api/go-data/onnx/install", "POST /api/go-data/onnx/restore-runtime"},
		// The catalog's reads are public data; its refresh makes the server ask GitHub and
		// Hugging Face again, so it is for this computer only.
		LocalOnly: []string{"POST /api/go-data/onnx/uninstall", "POST /api/go-data/onnx/uninstall-runtime", "POST /api/go-data/onnx/catalog/refresh"},
		Handler:   func(d Deps) http.Handler { return newONNX(d.Core) },
	})
}

// onnxPaths maps a port 3000 route to the control API's.
var onnxPaths = map[string]string{
	"GET /api/go-data/onnx/engines":    "/api/onnx/engines",
	"POST /api/go-data/onnx/speech":    "/api/onnx/speech",
	"POST /api/go-data/onnx/install":   "/api/onnx/install", // streams progress, one JSON object per line
	"POST /api/go-data/onnx/uninstall": "/api/onnx/uninstall",
	// removes the runtime and keeps the models (Settings > Storage)
	"POST /api/go-data/onnx/uninstall-runtime": "/api/onnx/uninstall-runtime",
	// downloads the removed runtime again (streams progress, one JSON object per line)
	"POST /api/go-data/onnx/restore-runtime": "/api/onnx/restore-runtime",
}

const (
	onnxCatalogFront = "/api/go-data/onnx/catalog/"
	onnxCatalogCore  = "/api/onnx/catalog/"
)

func newONNX(core *Core) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		path, ok := onnxPaths[r.Method+" "+r.URL.Path]
		catalog := strings.HasPrefix(r.URL.Path, onnxCatalogFront)
		if catalog {
			// the catalog answers its own routes (models?q=..., facets, files?name=...): same path under the
			// control API, with the query
			path, ok = onnxCatalogCore+strings.TrimPrefix(r.URL.EscapedPath(), onnxCatalogFront), true
			if r.URL.RawQuery != "" {
				path += "?" + r.URL.RawQuery
			}
		}
		if !ok {
			http.NotFound(w, r)
			return
		}
		contentType := ""
		var body []byte
		if r.Method == http.MethodPost && !catalog { // the catalog's one POST, refresh, has no body
			if !requireJSON(w, r) {
				return
			}
			b, ok := readBody(w, r)
			if !ok {
				return
			}
			contentType, body = "application/json", b
		}
		resp, err := core.do(r.Context(), r.Method, path, bytesReader(body), contentType)
		if err != nil {
			coreError(w, err)
			return
		}
		relay(w, resp)
	})
}
