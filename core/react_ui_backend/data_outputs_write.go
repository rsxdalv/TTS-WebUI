package react_ui_backend

// The two writes of the paged History page (data_outputs_page.go): make a
// collection, and save a generation into one. Go's history service does the
// file work and the path checks (internal/serverpy/history: names, symlinks,
// "never overwrite"); these routes only carry the browser's request to it.
//
//	POST /api/go-data/outputs-collections  {"name": "<new collection>"}
//	  -> {"collections": ["outputs", "favorites", "collections/<name>", ...]}
//	POST /api/go-data/outputs-save  {"directory": "<generation folder>", "to": "<collection>"}
//	  -> {"ok": true}
//	POST /api/go-data/outputs-delete  {"directory": "<generation folder>"}
//	  -> {"ok": true}
//
// A favorite is a save to "favorites". Delete removes one generation folder
// for good (the service refuses anything that is not a generation folder
// inside outputs/, favorites/ or collections/<name>); it cannot be undone, so
// the page asks first.
//
// "directory" is the card's folder_root ("outputs/<folder>", "favorites/...",
// "collections/<name>/<folder>"); "to" is "outputs", "favorites" or
// "collections/<name>". A copy never replaces what is there: saving the same
// generation twice answers 409. Errors of the service (400 for a bad name, 404,
// 409 for something that exists) are passed on as they are.
//
// Same rules as the other write routes (core_client.go): the body must be JSON,
// and nothing but the fields above reaches the service.

import (
	"bytes"
	"encoding/json"
	"net/http"
)

func init() {
	RegisterClaim(Claim{
		Switch: "data-outputs-write",
		Patterns: []string{
			"POST /api/go-data/outputs-collections",
			"POST /api/go-data/outputs-save",
			"POST /api/go-data/outputs-delete",
		},
		Handler: func(d Deps) http.Handler { return newOutputsWrite(d.Core) },
	})
}

func newOutputsWrite(core *Core) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !requireJSON(w, r) {
			return
		}
		raw, ok := readBody(w, r)
		if !ok {
			return
		}
		switch r.URL.Path {
		case "/api/go-data/outputs-collections":
			name, ok := strictBody(raw, "name")
			if !ok || name == "" {
				writeAPIError(w, http.StatusBadRequest, `body must be {"name": "<collection name>"}`)
				return
			}
			body, _ := json.Marshal(map[string]string{"name": name})
			resp, err := core.do(r.Context(), http.MethodPost, "/api/history/create-collection", bytesReader(body), "application/json")
			if err != nil {
				coreError(w, err)
				return
			}
			if resp.StatusCode != http.StatusOK {
				relay(w, resp)
				return
			}
			defer resp.Body.Close()
			var out struct {
				Collections []string `json:"collections"`
			}
			if json.NewDecoder(resp.Body).Decode(&out) != nil || out.Collections == nil {
				writeAPIError(w, http.StatusBadGateway, "the core API answered something unexpected")
				return
			}
			writeJSONStatus(w, http.StatusOK, map[string][]string{"collections": out.Collections})
		case "/api/go-data/outputs-save":
			var in struct {
				Directory string `json:"directory"`
				To        string `json:"to"`
			}
			dec := json.NewDecoder(bytes.NewReader(raw))
			dec.DisallowUnknownFields()
			if dec.Decode(&in) != nil || in.Directory == "" || in.To == "" {
				writeAPIError(w, http.StatusBadRequest, `body must be {"directory": "<generation folder>", "to": "<collection>"}`)
				return
			}
			body, _ := json.Marshal(in)
			resp, err := core.do(r.Context(), http.MethodPost, "/api/history/copy", bytesReader(body), "application/json")
			if err != nil {
				coreError(w, err)
				return
			}
			if resp.StatusCode != http.StatusOK {
				relay(w, resp)
				return
			}
			resp.Body.Close()
			writeJSONStatus(w, http.StatusOK, map[string]bool{"ok": true})
		case "/api/go-data/outputs-delete":
			dir, ok := strictBody(raw, "directory")
			if !ok || dir == "" {
				writeAPIError(w, http.StatusBadRequest, `body must be {"directory": "<generation folder>"}`)
				return
			}
			body, _ := json.Marshal(map[string]string{"directory": dir})
			resp, err := core.do(r.Context(), http.MethodPost, "/api/history/delete", bytesReader(body), "application/json")
			if err != nil {
				coreError(w, err)
				return
			}
			if resp.StatusCode != http.StatusOK {
				relay(w, resp)
				return
			}
			resp.Body.Close()
			writeJSONStatus(w, http.StatusOK, map[string]bool{"ok": true})
		default:
			http.NotFound(w, r)
		}
	})
}
