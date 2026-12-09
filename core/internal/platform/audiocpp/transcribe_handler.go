package audiocpp

import (
	"errors"
	"net/http"
)

// TranscribeBody is POST transcribe.
type TranscribeBody struct {
	Model string `json:"model"`
	// Audio is a 16-bit PCM WAV, base64 (a data: URI is fine).
	Audio    string         `json:"audio"`
	Language string         `json:"language,omitempty"`
	Options  map[string]any `json:"options,omitempty"`
}

func (h *Handler) transcribe(w http.ResponseWriter, r *http.Request, srv *Server) {
	var in TranscribeBody
	if err := decodeLimit(w, r, &in, maxProcessBody); err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	audio, err := decodeAudioField("audio", in.Audio)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	t, err := srv.Transcribe(r.Context(), TranscribeRequest{Model: in.Model, Audio: audio, Language: in.Language, Options: in.Options})
	switch {
	case errors.Is(err, ErrCancelled):
		writeJSON(w, http.StatusConflict, map[string]any{"error": err.Error(), "cancelled": true})
	case errors.Is(err, ErrBusy):
		writeErr(w, http.StatusConflict, err.Error())
	case errors.As(err, new(RequestError)):
		writeErr(w, http.StatusBadRequest, err.Error())
	case err != nil:
		h.logf("audiocpp: transcribe failed: %v", err)
		writeErr(w, http.StatusBadGateway, err.Error())
	default:
		// The transcript itself is not logged and nothing is saved.
		h.logf("audiocpp: transcribed %.1f s with %s", t.Seconds, t.Model)
		writeJSON(w, http.StatusOK, t)
	}
}
