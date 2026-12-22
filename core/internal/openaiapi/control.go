package openaiapi

import (
	"net/http"

	"github.com/rsxdalv/TTS-WebUI/core/internal/httpjson"
)

const (
	// TokenHeader carries the shared secret (same as history, logview, audioenc).
	TokenHeader = "X-TTS-Core-Token"
	// Prefix is the path prefix of the control API.
	Prefix = "/api/openai-api/"
)

// Handler serves the control API under Prefix, for the launcher's control
// listener (loopback, token):
//
//	GET  status    the Status
//	POST start     listens on the configured host and port
//	POST stop      closes the listener
//	POST restart   stop and start: applies a new host or port
//
// A start that cannot listen answers 409 with the reason; the others answer the
// Status.
func (s *Server) Handler(token string) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if token == "" || !sameKey(r.Header.Get(TokenHeader), token) {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		op := r.URL.Path[len(Prefix):]
		switch {
		case r.Method == http.MethodGet && op == "status":
			httpjson.Write(w, http.StatusOK, s.Status())
		case r.Method == http.MethodPost && op == "stop":
			httpjson.Write(w, http.StatusOK, s.Stop())
		case r.Method == http.MethodPost && (op == "start" || op == "restart"):
			start := s.Start
			if op == "restart" {
				start = s.Restart
			}
			st, err := start()
			if err != nil {
				httpjson.Write(w, http.StatusConflict, map[string]any{"error": err.Error(), "status": st})
				return
			}
			httpjson.Write(w, http.StatusOK, st)
		default:
			http.NotFound(w, r)
		}
	})
}
