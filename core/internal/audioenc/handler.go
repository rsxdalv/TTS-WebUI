package audioenc

import (
	"crypto/sha256"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
)

const (
	// TokenHeader carries the shared secret (same as history, logview, extcatalog).
	TokenHeader = "X-TTS-Core-Token"
	// Prefix is the path prefix of the API.
	Prefix = "/api/audio/"

	// maxBody caps a WAV sent for encoding (a 30 minute 24 kHz float WAV is 170 MB).
	maxBody = 256 << 20
)

// Handler serves the API under Prefix, for the control API (loopback, token).
//
//	POST encode?format=flac|opus|wav|pcm   body: a WAV file
//	  -> 200 the encoded bytes, Content-Type of the format
//	  -> 400 {"error"} the body is not a usable WAV, or the format is unknown
//	  -> 422 {"error"} the format has no built-in encoder (mp3, aac)
//
// pcm is OpenAI's: raw 16-bit little-endian samples at 24 kHz.
func Handler(token string, logf func(format string, args ...any)) http.Handler {
	if logf == nil {
		logf = func(string, ...any) {}
	}
	return &handler{token: token, logf: logf}
}

type handler struct {
	token string
	logf  func(format string, args ...any)
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func (h *handler) authorized(r *http.Request) bool {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	if ip := net.ParseIP(host); ip == nil || !ip.IsLoopback() || h.token == "" {
		return false
	}
	got := sha256.Sum256([]byte(r.Header.Get(TokenHeader)))
	want := sha256.Sum256([]byte(h.token))
	return subtle.ConstantTimeCompare(got[:], want[:]) == 1
}

func (h *handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if !h.authorized(r) {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "forbidden"})
		return
	}
	if r.URL.Path != Prefix+"encode" {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "not found"})
		return
	}
	if r.Method != http.MethodPost {
		w.Header().Set("Allow", http.MethodPost)
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "POST only"})
		return
	}
	for k := range r.URL.Query() {
		if k != "format" {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "unknown parameter " + k})
			return
		}
	}
	f, err := ParseFormat(r.URL.Query().Get("format"))
	if err != nil {
		code := http.StatusBadRequest
		if errors.Is(err, ErrNotBuiltIn) {
			code = http.StatusUnprocessableEntity
		}
		writeJSON(w, code, map[string]string{"error": err.Error()})
		return
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxBody))
	if err != nil {
		writeJSON(w, http.StatusRequestEntityTooLarge, map[string]string{"error": "the WAV is too large"})
		return
	}
	a, err := DecodeWAV(body)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	out, err := Encode(f, a)
	if err != nil {
		h.logf("audioenc: %s: %v", f, err)
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	w.Header().Set("Content-Type", f.ContentType())
	_, _ = w.Write(out)
}
