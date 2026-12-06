package react_ui_backend

// Notices: the state behind the splash and changelog dialogs of the app shell
// (documentation/core-rewrite/NOTICES.md). The notices themselves (their text,
// when they apply) live in the frontend; this file only remembers which ones a
// person has finished with, in config.json["notices"]:
//
//	{"setup.network": {"state": "done", "at": "2026-12-01T10:00:00Z"}}
//
// "Later" is not stored: the page keeps it for the browser session.

import (
	"bytes"
	"encoding/json"
	"net/http"
	"regexp"
	"time"
)

func init() {
	RegisterClaim(Claim{
		Switch:   "core-notices",
		Patterns: []string{"GET /api/go-data/notices", "PUT /api/go-data/notices/{id}"},
		// A device on the network does not dismiss what this computer's owner has to read.
		LocalOnly: []string{"PUT /api/go-data/notices/{id}"},
		Handler:   func(d Deps) http.Handler { return newNotices(d.Core) },
	})
}

const (
	noticesSection = "notices"
	maxNotices     = 256
)

var noticeID = regexp.MustCompile(`^[a-z0-9][a-z0-9._-]{0,63}$`)

type noticeEntry struct {
	State string `json:"state"`
	At    string `json:"at"`
}

type noticesView struct {
	Notices map[string]noticeEntry `json:"notices"`
}

func noticesOf(section map[string]json.RawMessage) noticesView {
	v := noticesView{Notices: map[string]noticeEntry{}}
	for id, raw := range section {
		var e noticeEntry
		if json.Unmarshal(raw, &e) == nil && (e.State == "dismissed" || e.State == "done") {
			v.Notices[id] = e
		}
	}
	return v
}

func newNotices(core *Core) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		section, err := loadNamed(core, r, noticesSection)
		if err != nil {
			coreError(w, err)
			return
		}
		if r.Method == http.MethodGet {
			writeJSONStatus(w, http.StatusOK, noticesOf(section))
			return
		}
		id := r.PathValue("id")
		if !noticeID.MatchString(id) {
			writeAPIError(w, http.StatusBadRequest, "the notice id is 1 to 64 characters of a-z, 0-9, . _ -")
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
			State string `json:"state"`
		}
		dec := json.NewDecoder(bytes.NewReader(body))
		dec.DisallowUnknownFields()
		if err := dec.Decode(&in); err != nil || dec.More() || (in.State != "dismissed" && in.State != "done") {
			writeAPIError(w, http.StatusBadRequest, `body must be {"state": "dismissed" | "done"}`)
			return
		}
		if _, known := section[id]; !known && len(section) >= maxNotices {
			writeAPIError(w, http.StatusBadRequest, "too many notices are stored")
			return
		}
		b, _ := json.Marshal(noticeEntry{State: in.State, At: time.Now().UTC().Format(time.RFC3339)})
		section[id] = b
		if err := replaceNamed(core, r, noticesSection, section); err != nil {
			coreError(w, err)
			return
		}
		writeJSONStatus(w, http.StatusOK, noticesOf(section))
	})
}
