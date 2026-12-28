package react_ui_backend

// What a share-link visitor is answered where a page they use needs part of an
// answer: the MiniMax and openai synthesis pages generate for them, but the
// addresses those go to, and where the keys come from, are the owner's.

import (
	"net/http"

	"github.com/rsxdalv/TTS-WebUI/core/internal/share"
)

// visitorEndpoint is what generating with an endpoint takes: no URL, no word of
// its key. Fields are named here so that a new one is not passed on by default.
type visitorEndpoint struct {
	Name  string `json:"name"`
	Model string `json:"model,omitempty"`
	Voice string `json:"voice,omitempty"`
}

func visitorEndpoints(w http.ResponseWriter, r *http.Request, core *Core) {
	var list []visitorEndpoint
	if err := core.getJSON(r.Context(), "/api/openai/endpoints", &list); err != nil {
		coreError(w, err)
		return
	}
	writeJSONStatus(w, http.StatusOK, orEmpty(list))
}

type visitorMiniMax struct {
	Model  string `json:"model"`
	Voice  string `json:"voice"`
	HasKey bool   `json:"has_key"`
}

func visitorMiniMaxSettings(w http.ResponseWriter, r *http.Request, core *Core) {
	var set visitorMiniMax
	if err := core.getJSON(r.Context(), "/api/minimax/settings", &set); err != nil {
		coreError(w, err)
		return
	}
	writeJSONStatus(w, http.StatusOK, set)
}

const visitorSpeechText = "the speech could not be made; the person who runs this app can find the reason in its log"

// relaySpeech relays the answer to a generate call. A failure on the far side
// is worded with the address it was sent to, which a visitor is not told.
func relaySpeech(w http.ResponseWriter, r *http.Request, resp *http.Response) {
	if share.IsVisitor(r.Context()) && resp.StatusCode >= http.StatusInternalServerError {
		resp.Body.Close()
		writeAPIError(w, resp.StatusCode, visitorSpeechText)
		return
	}
	relay(w, resp)
}
