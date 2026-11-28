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

// Options configure the handler.
type Options struct {
	Token string
	// FFmpeg returns the path of an ffmpeg for mp3 and aac, or "" when there is
	// none. It is called per request, so an ffmpeg installed later is found. Nil
	// means there is none.
	FFmpeg func() string
	Logf   func(format string, args ...any)
}

// Handler serves the API under Prefix, for the control API (loopback, token).
//
//	POST encode?format=flac|opus|wav|pcm|mp3|aac   body: a WAV file
//	  -> 200 the encoded bytes, Content-Type of the format
//	  -> 400 {"error"} the body is not a usable WAV, or the format is unknown
//	  -> 422 {"error"} mp3 or aac, and there is no ffmpeg (or one without the encoder)
//	  -> 500 {"error"} ffmpeg failed
//
// flac, opus, wav and pcm are made in Go; mp3 and aac by ffmpeg as a separate
// process (see ffmpeg.go). pcm is OpenAI's: raw 16-bit little-endian samples at
// 24 kHz.
func Handler(opts Options) http.Handler {
	if opts.Logf == nil {
		opts.Logf = func(string, ...any) {}
	}
	return &handler{opts}
}

type handler struct{ opts Options }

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
	if ip := net.ParseIP(host); ip == nil || !ip.IsLoopback() || h.opts.Token == "" {
		return false
	}
	got := sha256.Sum256([]byte(r.Header.Get(TokenHeader)))
	want := sha256.Sum256([]byte(h.opts.Token))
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
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxBody))
	if err != nil {
		writeJSON(w, http.StatusRequestEntityTooLarge, map[string]string{"error": "the WAV is too large"})
		return
	}
	var out []byte
	if f.External() {
		if len(body) < 12 || string(body[0:4]) != "RIFF" || string(body[8:12]) != "WAVE" {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "audioenc: not a WAV file"})
			return
		}
		exe := ""
		if h.opts.FFmpeg != nil {
			exe = h.opts.FFmpeg()
		}
		out, err = EncodeWithFFmpeg(r.Context(), exe, f, body)
		if err != nil {
			code := http.StatusInternalServerError
			if errors.Is(err, ErrNoFFmpeg) {
				code = http.StatusUnprocessableEntity
			} else {
				h.opts.Logf("audioenc: %s: %v", f, err)
			}
			writeJSON(w, code, map[string]string{"error": err.Error()})
			return
		}
	} else {
		a, err := DecodeWAV(body)
		if err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
			return
		}
		if out, err = Encode(f, a); err != nil {
			h.opts.Logf("audioenc: %s: %v", f, err)
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
			return
		}
	}
	w.Header().Set("Content-Type", f.ContentType())
	_, _ = w.Write(out)
}
