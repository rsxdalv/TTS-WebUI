package extui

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

	"github.com/rsxdalv/TTS-WebUI/core/react_ui_backend/apijson"
)

type addOnsManage struct{ root string }

// NewModulesManage lists, installs and removes add-ons (/api/go-data/add-ons).
func NewModulesManage(root string) http.Handler { return &addOnsManage{root: root} }

func (m *addOnsManage) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	switch r.URL.Path {
	case "/api/go-data/add-ons":
		list, err := ListAddOns(m.root)
		if err != nil {
			apijson.Error(w, http.StatusInternalServerError, err.Error())
			return
		}
		apijson.Write(w, http.StatusOK, map[string]any{"add_ons": list})
	case "/api/go-data/add-ons/install":
		m.install(w, r)
	case "/api/go-data/add-ons/remove":
		m.remove(w, r)
	default:
		http.NotFound(w, r)
	}
}

func (m *addOnsManage) install(w http.ResponseWriter, r *http.Request) {
	if !apijson.Require(w, r) {
		return
	}
	var in struct {
		Dir string `json:"dir"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<16)).Decode(&in); err != nil {
		apijson.Error(w, http.StatusBadRequest, "the body must be {\"dir\": \"<folder of a built add-on>\"}")
		return
	}
	dir := strings.TrimSpace(in.Dir)
	if dir == "" || !filepath.IsAbs(dir) {
		apijson.Error(w, http.StatusBadRequest, "dir must be the absolute path of the folder `vite build` made (the one with addon.build.json)")
		return
	}
	if st, err := os.Stat(dir); err != nil || !st.IsDir() {
		apijson.Error(w, http.StatusBadRequest, dir+" is not a folder")
		return
	}
	info, err := InstallAddOn(m.root, dir)
	if err != nil {
		apijson.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	apijson.Write(w, http.StatusOK, map[string]any{"installed": info})
}

func (m *addOnsManage) remove(w http.ResponseWriter, r *http.Request) {
	if !apijson.Require(w, r) {
		return
	}
	var in struct {
		ID string `json:"id"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<16)).Decode(&in); err != nil || !extModuleID.MatchString(in.ID) {
		apijson.Error(w, http.StatusBadRequest, "the body must be {\"id\": \"<add-on id>\"}")
		return
	}
	found, err := RemoveAddOn(m.root, in.ID)
	switch {
	case err != nil && !errors.Is(err, os.ErrNotExist):
		apijson.Error(w, http.StatusInternalServerError, err.Error())
	case !found:
		apijson.Error(w, http.StatusNotFound, in.ID+" is not installed")
	default:
		apijson.Write(w, http.StatusOK, map[string]any{"removed": in.ID})
	}
}
