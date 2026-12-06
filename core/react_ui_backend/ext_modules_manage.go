package react_ui_backend

// The routes behind the Add-ons page's management part: list what is installed,
// install a built add-on folder, remove one. Installing runs someone's code in
// the page next time it loads, so install and remove are Privileged (the control
// port, or this computer with no control port); the list is open.

import (
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"strings"
)

func init() {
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
		Handler: func(d Deps) http.Handler { return newAddOnsManage(d.Root) },
	})
}

type addOnsManage struct{ root string }

func newAddOnsManage(root string) http.Handler { return &addOnsManage{root: root} }

func (m *addOnsManage) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	switch r.URL.Path {
	case "/api/go-data/add-ons":
		list, err := ListAddOns(m.root)
		if err != nil {
			writeAPIError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSONStatus(w, http.StatusOK, map[string]any{"add_ons": list})
	case "/api/go-data/add-ons/install":
		m.install(w, r)
	case "/api/go-data/add-ons/remove":
		m.remove(w, r)
	default:
		http.NotFound(w, r)
	}
}

func (m *addOnsManage) install(w http.ResponseWriter, r *http.Request) {
	if !requireJSON(w, r) {
		return
	}
	var in struct {
		Dir string `json:"dir"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<16)).Decode(&in); err != nil {
		writeAPIError(w, http.StatusBadRequest, "the body must be {\"dir\": \"<folder of a built add-on>\"}")
		return
	}
	dir := strings.TrimSpace(in.Dir)
	if dir == "" || !filepath.IsAbs(dir) {
		writeAPIError(w, http.StatusBadRequest, "dir must be the absolute path of the folder `vite build` made (the one with addon.build.json)")
		return
	}
	if st, err := os.Stat(dir); err != nil || !st.IsDir() {
		writeAPIError(w, http.StatusBadRequest, dir+" is not a folder")
		return
	}
	info, err := InstallAddOn(m.root, dir)
	if err != nil {
		writeAPIError(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSONStatus(w, http.StatusOK, map[string]any{"installed": info})
}

func (m *addOnsManage) remove(w http.ResponseWriter, r *http.Request) {
	if !requireJSON(w, r) {
		return
	}
	var in struct {
		ID string `json:"id"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<16)).Decode(&in); err != nil || !extModuleID.MatchString(in.ID) {
		writeAPIError(w, http.StatusBadRequest, "the body must be {\"id\": \"<add-on id>\"}")
		return
	}
	found, err := RemoveAddOn(m.root, in.ID)
	switch {
	case err != nil && !errors.Is(err, os.ErrNotExist):
		writeAPIError(w, http.StatusInternalServerError, err.Error())
	case !found:
		writeAPIError(w, http.StatusNotFound, in.ID+" is not installed")
	default:
		writeJSONStatus(w, http.StatusOK, map[string]any{"removed": in.ID})
	}
}
