package openaiapi

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/audioenc"
)

// maxConverted caps the WAV held in memory while it is converted (a 30 minute
// 24 kHz float WAV is 170 MB).
const maxConverted = 256 << 20

// formatToConvert says whether this request's answer is made here: the format is
// one audioenc makes (everything but wav) and the client did not ask for a
// stream, which stays a streamed WAV. An unknown format is the engine's to refuse.
func formatToConvert(format string, stream bool) (audioenc.Format, bool) {
	if stream {
		return "", false
	}
	f, err := audioenc.ParseFormat(format)
	if err != nil || f == audioenc.WAV {
		return "", false
	}
	return f, true
}

// withWAVFormat rewrites the request body so the engine answers WAV, keeping every
// other field as the client sent it.
func withWAVFormat(body []byte) ([]byte, bool) {
	var doc map[string]json.RawMessage
	if json.Unmarshal(body, &doc) != nil {
		return nil, false
	}
	doc["response_format"] = json.RawMessage(`"wav"`)
	delete(doc, "stream") // a WAV answer is whole
	out, err := json.Marshal(doc)
	return out, err == nil
}

// capture holds an answer in memory instead of sending it, so it can be converted.
type capture struct {
	h    http.Header
	code int
	buf  bytes.Buffer
	over bool
}

func (c *capture) Header() http.Header {
	if c.h == nil {
		c.h = http.Header{}
	}
	return c.h
}

func (c *capture) WriteHeader(code int) {
	if c.code == 0 {
		c.code = code
	}
}

func (c *capture) Write(b []byte) (int, error) {
	if c.code == 0 {
		c.code = http.StatusOK
	}
	if c.buf.Len()+len(b) > maxConverted {
		c.over = true
		return 0, errors.New("the answer is too large to convert")
	}
	return c.buf.Write(b)
}

// Flush lets a ReverseProxy with a flush interval write into a capture.
func (c *capture) Flush() {}

// speechConverted asks for a WAV, holds it, and answers it as format f. When the
// answer is not a WAV (an error from the engine, a refusal) it is passed on as it
// came; when the conversion cannot be done (mp3 without an ffmpeg) the WAV is
// answered as WAV and its Content-Type says so.
func (s *Server) speechConverted(w http.ResponseWriter, r *http.Request, model string, f audioenc.Format, wavBody []byte) {
	c := &capture{}
	s.dispatchSpeech(c, r, model, wavBody, false)
	if c.code == 0 {
		c.code = http.StatusOK
	}
	ct := strings.ToLower(c.Header().Get("Content-Type"))
	isWAV := c.code == http.StatusOK && !c.over &&
		(strings.HasPrefix(ct, "audio/wav") || strings.HasPrefix(ct, "audio/x-wav") || bytes.HasPrefix(c.buf.Bytes(), []byte("RIFF")))
	if isWAV {
		out, err := s.convert(r.Context(), f, c.buf.Bytes())
		if err == nil {
			h := w.Header()
			for k, v := range c.h {
				h[k] = v
			}
			h.Del("Content-Length")
			h.Set("Content-Type", f.ContentType())
			h.Set("Content-Disposition", "attachment; filename=speech."+f.Extension())
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write(out)
			return
		}
		s.opts.Logf("openai api: could not make %s, answering WAV: %v", f, err)
	}
	if c.over {
		apiError(w, http.StatusBadGateway, "server_error", "the engine's answer is too large to convert")
		return
	}
	c.replay(w)
}

// replay answers what was captured, as it came.
func (c *capture) replay(w http.ResponseWriter) {
	for k, v := range c.h {
		w.Header()[k] = v
	}
	code := c.code
	if code == 0 {
		code = http.StatusOK
	}
	w.WriteHeader(code)
	_, _ = w.Write(c.buf.Bytes())
}

// convert makes format f from a WAV: in Go for flac, opus and pcm, by ffmpeg for
// mp3 and aac.
func (s *Server) convert(ctx context.Context, f audioenc.Format, wav []byte) ([]byte, error) {
	if f.External() {
		exe := ""
		if s.opts.FFmpeg != nil {
			exe = s.opts.FFmpeg()
		}
		return audioenc.EncodeWithFFmpeg(ctx, exe, f, wav)
	}
	a, err := audioenc.DecodeWAV(wav)
	if err != nil {
		return nil, err
	}
	return audioenc.Encode(f, a)
}
