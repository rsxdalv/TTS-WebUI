package react_ui_backend

// The routes behind the Extension Installer page's part for extension pages: list what is installed, check a built
// folder, install it, remove one. Installing writes down what a page may do, so checking (it reads a folder of this
// computer), installing and removing are Privileged (the control port, or this computer with no control port); the
// list is open, like the add-ons' list. The pages themselves are NormalOnly (ext_pages.go): the control port
// installs them and does not run them.

import (
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"strings"
)

func init() {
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
		Handler: func(d Deps) http.Handler { return newExtPagesManage(d.Root) },
	})
}

type extPagesManage struct{ root string }

func newExtPagesManage(root string) http.Handler { return &extPagesManage{root: root} }

func (m *extPagesManage) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	switch r.URL.Path {
	case "/api/go-data/ext-pages":
		list, err := ListExtPages(m.root)
		if err != nil {
			writeAPIError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSONStatus(w, http.StatusOK, map[string]any{"pages": list})
	case "/api/go-data/ext-pages/preview":
		m.preview(w, r)
	case "/api/go-data/ext-pages/install":
		m.install(w, r)
	case "/api/go-data/ext-pages/remove":
		m.remove(w, r)
	default:
		http.NotFound(w, r)
	}
}

type dirBody struct {
	Dir    string `json:"dir"`
	Digest string `json:"digest"`
}

func readDirBody(w http.ResponseWriter, r *http.Request) (dirBody, bool) {
	var in dirBody
	if !requireJSON(w, r) {
		return in, false
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<16)).Decode(&in); err != nil {
		writeAPIError(w, http.StatusBadRequest, "the body must be {\"dir\": \"<absolute path of a built page folder>\"}")
		return in, false
	}
	in.Dir = strings.TrimSpace(in.Dir)
	return in, true
}

func (m *extPagesManage) preview(w http.ResponseWriter, r *http.Request) {
	in, ok := readDirBody(w, r)
	if !ok {
		return
	}
	pv, err := PreviewExtPage(in.Dir)
	if err != nil {
		writeAPIError(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSONStatus(w, http.StatusOK, pv)
}

func (m *extPagesManage) install(w http.ResponseWriter, r *http.Request) {
	in, ok := readDirBody(w, r)
	if !ok {
		return
	}
	info, err := InstallExtPage(m.root, in.Dir, in.Digest)
	if err != nil {
		writeAPIError(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSONStatus(w, http.StatusOK, map[string]any{"installed": info})
}

func (m *extPagesManage) remove(w http.ResponseWriter, r *http.Request) {
	if !requireJSON(w, r) {
		return
	}
	var in struct {
		ID string `json:"id"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<16)).Decode(&in); err != nil || !extModuleID.MatchString(in.ID) {
		writeAPIError(w, http.StatusBadRequest, "the body must be {\"id\": \"<page id>\"}")
		return
	}
	found, err := RemoveExtPage(m.root, in.ID)
	switch {
	case err != nil && !errors.Is(err, os.ErrNotExist):
		writeAPIError(w, http.StatusInternalServerError, err.Error())
	case !found:
		writeAPIError(w, http.StatusNotFound, in.ID+" is not installed")
	default:
		writeJSONStatus(w, http.StatusOK, map[string]any{"removed": in.ID})
	}
}
