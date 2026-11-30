package react_ui_backend

// The audiocpp platform's routes (P7): what is installed, generate and cancel.
// They forward to the control API (platform/audiocpp). Installing and removing
// the platform and its models is not here: it is the Extensions page of the
// launcher (D30). Cancel is open to whoever can generate (they can already tie
// the server up); stopping the server is not offered to the browser at all.

import (
	"net/http"
)

func init() {
	RegisterClaim(Claim{
		Switch: "core-audiocpp",
		Patterns: []string{
			"GET /api/go-data/audiocpp/status",
			"POST /api/go-data/audiocpp/speech",
			"POST /api/go-data/audiocpp/cancel",
		},
		Handler: func(d Deps) http.Handler { return newAudioCpp(d.Core) },
	})
}

// maxSpeechBody matches the control API's limit for a speech request with a reference clip.
const maxSpeechBody = 8 << 20

func newAudioCpp(core *Core) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var path string
		switch r.URL.Path {
		case "/api/go-data/audiocpp/status":
			path = "/api/audiocpp/status"
		case "/api/go-data/audiocpp/speech":
			path = "/api/audiocpp/speech"
		default:
			path = "/api/audiocpp/cancel"
		}
		var body []byte
		contentType := ""
		if r.Method == http.MethodPost {
			if !requireJSON(w, r) {
				return
			}
			// A speech request may carry a reference clip (up to 5 MiB of WAV, as base64).
			limit := int64(maxCoreBody)
			if path == "/api/audiocpp/speech" {
				limit = maxSpeechBody
			}
			b, ok := readBodyLimit(w, r, limit)
			if !ok {
				return
			}
			body, contentType = b, "application/json"
		}
		resp, err := core.do(r.Context(), r.Method, path, bytesReader(body), contentType)
		if err != nil {
			coreError(w, err)
			return
		}
		relay(w, resp)
	})
}
