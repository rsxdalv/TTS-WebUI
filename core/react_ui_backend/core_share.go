package react_ui_backend

// Sharing the app through qURL links (internal/share). Two separate steps: a
// person downloads qurl (when there is none), then turns sharing on. Neither
// happens by itself or as part of the other, and both need LayerV's terms
// accepted, since those cover installing the tool too. Downloading installs
// software and turning on changes who can reach the app, so both are privileged;
// turning off is not. config.json["share"] remembers the acceptance:
//
//	{"consent": {"terms": "https://layerv.ai/terms/", "at": "2026-12-23T10:00:00Z"}}

import (
	"bytes"
	"encoding/json"
	"errors"
	"net/http"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/share"
)

const shareSection = "share"

// shareManager is share.Default; the tests replace it.
var shareManager = share.Default

func init() {
	RegisterClaim(Claim{
		Switch: "core-share",
		Patterns: []string{
			"GET /api/go-data/share",
			"POST /api/go-data/share/download",
			"POST /api/go-data/share/start",
			"POST /api/go-data/share/link",
			"POST /api/go-data/share/stop",
		},
		Privileged: []string{"POST /api/go-data/share/download", "POST /api/go-data/share/start", "POST /api/go-data/share/link"},
		LocalOnly:  []string{"GET /api/go-data/share", "POST /api/go-data/share/stop"},
		Handler:    func(d Deps) http.Handler { return newShare(d.Core, shareManager) },
	})
}

type shareView struct {
	share.Status
	// Consented: the terms were accepted before, so the box starts ticked.
	Consented bool     `json:"consented"`
	TTLs      []string `json:"ttls"`
}

func newShare(core *Core, m *share.Manager) http.Handler {
	view := func(r *http.Request) shareView {
		section, err := loadNamed(core, r, shareSection)
		_, consented := section["consent"]
		return shareView{Status: m.Status(), Consented: err == nil && consented, TTLs: share.LinkTTLs}
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet {
			writeJSONStatus(w, http.StatusOK, view(r))
			return
		}
		if !requireJSON(w, r) {
			return
		}
		body, ok := readBodyLimit(w, r, 1024)
		if !ok {
			return
		}
		var in struct {
			AcceptTerms bool   `json:"accept_terms"`
			TTL         string `json:"ttl"`
		}
		dec := json.NewDecoder(bytes.NewReader(body))
		dec.DisallowUnknownFields()
		if err := dec.Decode(&in); err != nil || dec.More() {
			writeAPIError(w, http.StatusBadRequest, "the body is not the JSON this expects")
			return
		}
		switch r.URL.Path {
		case "/api/go-data/share/download", "/api/go-data/share/start":
			if !in.AcceptTerms {
				writeAPIError(w, http.StatusBadRequest, "accept LayerV's Terms of Service and Privacy Policy first")
				return
			}
			section, err := loadNamed(core, r, shareSection)
			if err != nil {
				coreError(w, err)
				return
			}
			b, _ := json.Marshal(map[string]string{"terms": "https://layerv.ai/terms/", "at": time.Now().UTC().Format(time.RFC3339)})
			section["consent"] = b
			if err := replaceNamed(core, r, shareSection, section); err != nil {
				coreError(w, err)
				return
			}
			act := m.Start
			if r.URL.Path == "/api/go-data/share/download" {
				act = func() error { return m.Install(r.Context()) }
			}
			if err := act(); err != nil {
				writeShareError(w, err)
				return
			}
		case "/api/go-data/share/link":
			link, err := m.Link(r.Context(), in.TTL)
			if err != nil {
				writeShareError(w, err)
				return
			}
			w.Header().Set("Cache-Control", "no-store")
			writeJSONStatus(w, http.StatusOK, link)
			return
		case "/api/go-data/share/stop":
			m.Stop()
		}
		writeJSONStatus(w, http.StatusOK, view(r))
	})
}

func writeShareError(w http.ResponseWriter, err error) {
	code := http.StatusBadGateway
	switch {
	case errors.Is(err, share.ErrBadTTL):
		code = http.StatusBadRequest
	case errors.Is(err, share.ErrBusy), errors.Is(err, share.ErrNotOn), errors.Is(err, share.ErrNotInstalled):
		code = http.StatusConflict
	case errors.Is(err, share.ErrUnavailable):
		code = http.StatusServiceUnavailable
	}
	writeAPIError(w, code, err.Error())
}
