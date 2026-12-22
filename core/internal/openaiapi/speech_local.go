package openaiapi

// POST /v1/audio/speech served by models that live in this process (the ONNX
// models), the speech side of transcriptions_local.go. A model an engine
// registers or can be started for keeps going to the engine; only a name no
// engine claims is looked up here.

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"slices"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/httpjson"
)

// Speaker is an in-process text-to-speech backend.
type Speaker interface {
	// Models are the ids that can speak now (installed).
	Models(ctx context.Context) []string
	// Voices are the voice names of one model, the default first.
	Voices(ctx context.Context, model string) []string
	// Speak answers a WAV. voice is what the client sent ("" when none) and speed
	// 0 for normal. An error for which Refused answers true is the client's fault.
	Speak(ctx context.Context, model, input, voice string, speed float64) ([]byte, error)
	Refused(err error) bool
}

func (s *Server) localSpeakers(ctx context.Context) []string {
	if s.opts.Speaker == nil {
		return nil
	}
	return s.opts.Speaker.Models(ctx)
}

func (s *Server) speaksLocally(ctx context.Context, model string) bool {
	return model != "" && slices.Contains(s.localSpeakers(ctx), model)
}

// speakLocal answers a speech request with a whole WAV, also when a stream was asked.
func (s *Server) speakLocal(w http.ResponseWriter, r *http.Request, model string, body []byte) {
	var req struct {
		Input string  `json:"input"`
		Voice any     `json:"voice"`
		Speed float64 `json:"speed"`
	}
	if json.Unmarshal(body, &req) != nil {
		apiError(w, http.StatusBadRequest, "invalid_request_error", "the request is not valid JSON, or a field has the wrong type")
		return
	}
	voice, _ := req.Voice.(string)
	ctx, cancel := context.WithTimeout(r.Context(), transcribeTimeout)
	defer cancel()
	wav, err := s.opts.Speaker.Speak(ctx, model, req.Input, strings.TrimSpace(voice), req.Speed)
	switch {
	case err == nil:
		w.Header().Set("Content-Type", "audio/wav")
		_, _ = w.Write(wav)
	case r.Context().Err() != nil: // the client went away
	case s.opts.Speaker.Refused(err):
		apiError(w, http.StatusBadRequest, "invalid_request_error", err.Error())
	case errors.Is(ctx.Err(), context.DeadlineExceeded):
		apiError(w, http.StatusGatewayTimeout, "server_error", "the speech took too long")
	default:
		apiError(w, http.StatusBadGateway, "server_error", "the speech model failed: "+err.Error())
	}
}

// localVoices answers GET /v1/audio/voices/{model} for a model of this process.
func (s *Server) localVoices(w http.ResponseWriter, r *http.Request, model string) {
	voices := []map[string]string{}
	for _, v := range s.opts.Speaker.Voices(r.Context(), model) {
		voices = append(voices, map[string]string{"id": v, "name": "voice " + v})
	}
	httpjson.Write(w, http.StatusOK, map[string]any{"voices": voices})
}
