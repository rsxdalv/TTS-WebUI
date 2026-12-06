package react_ui_backend

// Extension lists (the read-only part of extension_list_tab,
// extension_decorator_list_tab, the Extension Catalog and
// custom_extensions_installer; all but the lists are React pages now). Only the lists are served here.
//
// Install and uninstall by package name are in core_extensions_install.go (a
// named exception). Dependency checks, "add entries" and install-entry are NOT
// served on port 3000: install-entry takes requirements that came from a pasted
// text. Those stay in the Gradio tabs and in the launcher's Extensions page on
// the token-protected port.

import (
	"encoding/json"
	"net/http"
	"net/url"
	"slices"
	"strings"
)

func init() {
	RegisterClaim(Claim{
		Switch:   "core-extensions",
		Patterns: []string{"GET /api/go-data/extensions/{kind}", "GET /api/go-data/extensions/{kind}/state", "GET /api/go-data/extensions/catalog", "POST /api/go-data/extensions/catalog/refresh"},
		// the refresh makes the server ask GitHub for the catalog files: not for a browser on another machine
		LocalOnly: []string{"POST /api/go-data/extensions/catalog/refresh"},
		Handler: func(d Deps) http.Handler {
			list, state, catalog, refresh := newExtensionList(d.Core), newExtensionState(d.Core), newExtensionCatalog(d.Core), newExtensionCatalogRefresh(d.Core)
			return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if strings.HasSuffix(r.URL.Path, "/catalog/refresh") {
					refresh.ServeHTTP(w, r)
					return
				}
				if strings.HasSuffix(r.URL.Path, "/catalog") {
					catalog.ServeHTTP(w, r)
					return
				}
				if strings.HasSuffix(r.URL.Path, "/state") {
					state.ServeHTTP(w, r)
					return
				}
				list.ServeHTTP(w, r)
			})
		},
	})
}

// extensionState is what the list page shows next to an entry.
type extensionState struct {
	Installed bool   `json:"installed"`
	Version   string `json:"version,omitempty"`
	Enabled   bool   `json:"enabled"`
	Autostart bool   `json:"autostart"`
	Proxy     string `json:"proxy,omitempty"`
}

// newExtensionState answers {package_name: state} for one kind: the control
// API's resolve answer (installed, version, enabled) of every class in the list.
func newExtensionState(core *Core) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		kind := r.PathValue("kind")
		if !slices.Contains([]string{"interface", "decorator"}, kind) {
			http.NotFound(w, r)
			return
		}
		var list []struct {
			Class string `json:"extension_class"`
		}
		if err := core.getJSON(r.Context(), "/api/extcatalog/list?kind="+kind, &list); err != nil {
			coreError(w, err)
			return
		}
		var classes []string
		for _, e := range list {
			if e.Class != "" && !slices.Contains(classes, e.Class) {
				classes = append(classes, e.Class)
			}
		}
		out := map[string]extensionState{}
		for _, class := range classes {
			var res struct {
				Extensions []struct {
					PackageName string `json:"package_name"`
					Enabled     bool   `json:"enabled"`
					Autostart   bool   `json:"autostart"`
					Installed   bool   `json:"installed"`
					Version     string `json:"version"`
					Proxy       string `json:"proxy"`
				} `json:"extensions"`
			}
			if err := core.getJSON(r.Context(), "/api/extcatalog/resolve?kind="+kind+"&extension_class="+url.QueryEscape(class), &res); err != nil {
				coreError(w, err)
				return
			}
			for _, x := range res.Extensions {
				out[x.PackageName] = extensionState{Installed: x.Installed, Version: x.Version, Enabled: x.Enabled, Autostart: x.Autostart, Proxy: x.Proxy}
			}
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		_ = json.NewEncoder(w).Encode(out)
	})
}

// newExtensionCatalog relays the native catalog: the web catalog's data held by the core (the embedded copy, or the
// clone on disk), every entry with installed and version. It is data only; installing stays in core_extensions_install.go.
func newExtensionCatalog(core *Core) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		resp, err := core.do(r.Context(), http.MethodGet, "/api/extcatalog/catalog", nil, "")
		if err != nil {
			coreError(w, err)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		relay(w, resp)
	})
}

// newExtensionCatalogRefresh has the core fetch the catalog's files again (from the web catalog's repository). The
// caller sends nothing: the source is the core's, never the request's.
func newExtensionCatalogRefresh(core *Core) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		resp, err := core.do(r.Context(), http.MethodPost, "/api/extcatalog/refresh", nil, "")
		if err != nil {
			coreError(w, err)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		relay(w, resp)
	})
}

func newExtensionList(core *Core) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		kind := r.PathValue("kind")
		if !slices.Contains([]string{"interface", "decorator"}, kind) {
			http.NotFound(w, r)
			return
		}
		resp, err := core.do(r.Context(), http.MethodGet, "/api/extcatalog/list?kind="+kind, nil, "")
		if err != nil {
			coreError(w, err)
			return
		}
		relay(w, resp)
	})
}
