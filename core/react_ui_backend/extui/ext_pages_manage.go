package extui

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

	"github.com/rsxdalv/TTS-WebUI/core/react_ui_backend/apijson"
)

type extPagesManage struct{ root string }

// NewPagesManage lists, checks, installs and removes extension pages (/api/go-data/ext-pages).
func NewPagesManage(root string) http.Handler { return &extPagesManage{root: root} }

func (m *extPagesManage) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	switch r.URL.Path {
	case "/api/go-data/ext-pages":
		list, err := ListExtPages(m.root)
		if err != nil {
			apijson.Error(w, http.StatusInternalServerError, err.Error())
			return
		}
		apijson.Write(w, http.StatusOK, map[string]any{"pages": list})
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
	if !apijson.Require(w, r) {
		return in, false
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<16)).Decode(&in); err != nil {
		apijson.Error(w, http.StatusBadRequest, "the body must be {\"dir\": \"<absolute path of a built page folder>\"}")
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
		apijson.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	apijson.Write(w, http.StatusOK, pv)
}

func (m *extPagesManage) install(w http.ResponseWriter, r *http.Request) {
	in, ok := readDirBody(w, r)
	if !ok {
		return
	}
	info, err := InstallExtPage(m.root, in.Dir, in.Digest)
	if err != nil {
		apijson.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	apijson.Write(w, http.StatusOK, map[string]any{"installed": info})
}

func (m *extPagesManage) remove(w http.ResponseWriter, r *http.Request) {
	if !apijson.Require(w, r) {
		return
	}
	var in struct {
		ID string `json:"id"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<16)).Decode(&in); err != nil || !extModuleID.MatchString(in.ID) {
		apijson.Error(w, http.StatusBadRequest, "the body must be {\"id\": \"<page id>\"}")
		return
	}
	found, err := RemoveExtPage(m.root, in.ID)
	switch {
	case err != nil && !errors.Is(err, os.ErrNotExist):
		apijson.Error(w, http.StatusInternalServerError, err.Error())
	case !found:
		apijson.Error(w, http.StatusNotFound, in.ID+" is not installed")
	default:
		apijson.Write(w, http.StatusOK, map[string]any{"removed": in.ID})
	}
}
