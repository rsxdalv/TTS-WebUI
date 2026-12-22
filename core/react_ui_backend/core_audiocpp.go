package react_ui_backend

// The audiocpp platform's routes (P7): what is installed, generate, cancel, stop and remove a model.
// They forward to the control API (platform/audiocpp). Installing the platform and its
// models is not here: it is the Extensions page of the launcher (D30). Removing a model
// is (Settings > Storage), on this computer only. Cancel is open to whoever can generate (they can already tie
// the server up). Stopping the server (the GPU memory report's eject button) is for this computer only.

import (
	"net/http"
)

func init() {
	RegisterClaim(Claim{
		Switch: "core-audiocpp",
		Patterns: []string{
			"GET /api/go-data/audiocpp/status",
			"POST /api/go-data/audiocpp/speech",
			"POST /api/go-data/audiocpp/process",
			"POST /api/go-data/audiocpp/transcribe",
			"POST /api/go-data/audiocpp/cancel",
			"POST /api/go-data/audiocpp/stop",
			"POST /api/go-data/audiocpp/uninstall",
			"POST /api/go-data/audiocpp/uninstall-runtime",
			"POST /api/go-data/audiocpp/restore-runtime",
		},
		// Restoring downloads a program onto the machine, so it is done on the control port only, like an install.
		Privileged: []string{"POST /api/go-data/audiocpp/restore-runtime"},
		// Removing a model deletes files of this app's own folder (Settings > Storage), like the other
		// local-only actions; installing is the Extensions page's job, on the control port. Stopping the
		// server frees its memory; it starts again with the next generation.
		LocalOnly: []string{"POST /api/go-data/audiocpp/stop", "POST /api/go-data/audiocpp/uninstall", "POST /api/go-data/audiocpp/uninstall-runtime"},
		Handler:   func(d Deps) http.Handler { return newAudioCpp(d.Core) },
	})
}

// maxSpeechBody matches the control API's limit for a speech request: a reference clip, or for
// a music model that plays along (Magenta RealTime 3) a whole track too, both as base64
// (platform/audiocpp audiotask.go).
const maxSpeechBody = 80 << 20

// maxProcessBody matches the control API's limit for a process or transcribe request (voice
// conversion, stem separation or speech to text): up to 48 MiB of WAV and a reference clip, as base64 (platform/audiocpp
// audiotask.go).
const maxProcessBody = 80 << 20

func newAudioCpp(core *Core) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var path string
		switch r.URL.Path {
		case "/api/go-data/audiocpp/status":
			path = "/api/audiocpp/status"
		case "/api/go-data/audiocpp/speech":
			path = "/api/audiocpp/speech"
		case "/api/go-data/audiocpp/process":
			path = "/api/audiocpp/process"
		case "/api/go-data/audiocpp/transcribe":
			path = "/api/audiocpp/transcribe"
		case "/api/go-data/audiocpp/stop":
			path = "/api/audiocpp/stop"
		case "/api/go-data/audiocpp/uninstall":
			path = "/api/audiocpp/uninstall"
		case "/api/go-data/audiocpp/uninstall-runtime":
			path = "/api/audiocpp/uninstall-runtime"
		case "/api/go-data/audiocpp/restore-runtime":
			path = "/api/audiocpp/restore-runtime"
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
			switch path {
			case "/api/audiocpp/speech":
				limit = maxSpeechBody
			case "/api/audiocpp/process", "/api/audiocpp/transcribe":
				limit = maxProcessBody
			}
			b, ok := readBodyLimit(w, r, limit)
			if !ok {
				return
			}
			body, contentType = b, "application/json"
		}
		call := core.do
		switch path {
		case "/api/audiocpp/speech", "/api/audiocpp/process", "/api/audiocpp/transcribe":
			call = core.doRun
		}
		resp, err := call(r.Context(), r.Method, path, bytesReader(body), contentType)
		if err != nil {
			coreError(w, err)
			return
		}
		relay(w, resp)
	})
}
