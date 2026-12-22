package openaiapi

// [pause:500] in the input of POST /v1/audio/speech (package pausetags): the
// model is asked for each stretch of text on its own, and the answer is one file
// with the silences between them.

import (
	"encoding/json"
	"net/http"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/audioenc"
	"github.com/rsxdalv/TTS-WebUI/core/internal/pausetags"
)

// speechWithPauses answers the whole file at once, also when a stream was asked,
// which is then WAV like every stream. doc is the request, every other field of
// which goes to the model with each stretch as the client sent it.
func (s *Server) speechWithPauses(w http.ResponseWriter, r *http.Request, model, format string, stream bool, doc map[string]json.RawMessage, parts []pausetags.Part) {
	f := audioenc.WAV
	if format != "" && !stream {
		var err error
		if f, err = audioenc.ParseFormat(format); err != nil {
			apiError(w, http.StatusBadRequest, "invalid_request_error", "unknown response_format")
			return
		}
	}
	if !pausetags.HasText(parts) {
		apiError(w, http.StatusBadRequest, "invalid_request_error", "the input has pause tags and no text to speak")
		return
	}
	doc["response_format"] = json.RawMessage(`"wav"`)
	delete(doc, "stream")

	var spoken []audioenc.Audio
	size := 0 // bytes of 16-bit audio
	for _, p := range parts {
		if p.Text == "" {
			continue
		}
		doc["input"], _ = json.Marshal(p.Text)
		body, err := json.Marshal(doc)
		if err != nil {
			apiError(w, http.StatusBadRequest, "invalid_request_error", "the request is not valid JSON")
			return
		}
		c := &capture{}
		s.dispatchSpeech(c, r, model, body, false)
		if r.Context().Err() != nil {
			return
		}
		if c.over {
			apiError(w, http.StatusBadGateway, "server_error", "the engine's answer is too large to join")
			return
		}
		if (c.code != 0 && c.code != http.StatusOK) || !strings.HasPrefix(c.buf.String(), "RIFF") {
			c.replay(w) // a refusal or an error of the engine, as it came
			return
		}
		a, err := audioenc.DecodeWAV(c.buf.Bytes())
		if err != nil {
			apiError(w, http.StatusBadGateway, "server_error", "the engine's WAV could not be read: "+err.Error())
			return
		}
		if len(spoken) > 0 && (a.Rate != spoken[0].Rate || a.Channels != spoken[0].Channels) {
			apiError(w, http.StatusBadGateway, "server_error", "the engine answered in two different sample rates")
			return
		}
		spoken = append(spoken, a)
		if size += 2 * len(a.Samples); size > maxConverted {
			break
		}
	}

	out := audioenc.Audio{Rate: spoken[0].Rate, Channels: spoken[0].Channels}
	for _, p := range parts {
		if p.Text == "" {
			size += 2 * pausetags.Frames(out.Rate, p.Pause) * out.Channels
		}
	}
	if size > maxConverted {
		apiError(w, http.StatusBadGateway, "server_error", "the audio is too long to join")
		return
	}
	next := 0
	for _, p := range parts {
		if p.Text == "" {
			out.Samples = append(out.Samples, make([]int16, pausetags.Frames(out.Rate, p.Pause)*out.Channels)...)
			continue
		}
		out.Samples = append(out.Samples, spoken[next].Samples...)
		next++
	}
	data, err := audioenc.Encode(audioenc.WAV, out)
	if err != nil {
		apiError(w, http.StatusBadGateway, "server_error", "the audio could not be joined: "+err.Error())
		return
	}
	if f != audioenc.WAV {
		if converted, err := s.convert(r.Context(), f, data); err == nil {
			data = converted
		} else {
			s.opts.Logf("openai api: could not make %s, answering WAV: %v", f, err)
			f = audioenc.WAV
		}
	}
	w.Header().Set("Content-Type", f.ContentType())
	w.Header().Set("Content-Disposition", "attachment; filename=speech."+f.Extension())
	_, _ = w.Write(data)
}
