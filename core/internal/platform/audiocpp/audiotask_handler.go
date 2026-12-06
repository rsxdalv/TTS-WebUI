package audiocpp

import (
	"encoding/base64"
	"errors"
	"net/http"
	"strings"
)

// ProcessBody is POST process.
type ProcessBody struct {
	Model string `json:"model"`
	// Audio is the input WAV, base64 (a data: URI is fine): the speech to convert (vc) or the
	// mixture to separate (sep). Reference is the target voice of a vc model, a WAV of at most
	// 5 MiB; ReferenceText its transcript.
	Audio         string         `json:"audio"`
	Reference     string         `json:"reference,omitempty"`
	ReferenceText string         `json:"reference_text,omitempty"`
	Options       map[string]any `json:"options,omitempty"`
}

// decodeAudioField is the bytes of a base64 field (a data: URI is fine); the error names the field.
func decodeAudioField(name, s string) ([]byte, error) {
	if i := strings.Index(s, ","); strings.HasPrefix(s, "data:") && i > 0 {
		s = s[i+1:]
	}
	b, err := base64.StdEncoding.DecodeString(s)
	if err != nil {
		return nil, errors.New("the " + name + " is not base64")
	}
	return b, nil
}

func (h *Handler) process(w http.ResponseWriter, r *http.Request, srv *Server) {
	var in ProcessBody
	if err := decodeLimit(w, r, &in, maxProcessBody); err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	audio, err := decodeAudioField("audio", in.Audio)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	var ref []byte
	if in.Reference != "" {
		if ref, err = decodeAudioField("reference", in.Reference); err != nil {
			writeErr(w, http.StatusBadRequest, err.Error())
			return
		}
	}
	out, err := srv.Process(r.Context(), ProcessRequest{Model: in.Model, Audio: audio, Reference: ref,
		ReferenceText: in.ReferenceText, Options: in.Options})
	switch {
	case errors.Is(err, ErrCancelled):
		writeJSON(w, http.StatusConflict, map[string]any{"error": err.Error(), "cancelled": true})
		return
	case errors.Is(err, ErrBusy):
		writeErr(w, http.StatusConflict, err.Error())
		return
	case errors.As(err, new(RequestError)):
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	case err != nil:
		h.logf("audiocpp: process failed: %v", err)
		writeErr(w, http.StatusBadGateway, err.Error())
		return
	}
	res, err := SaveProcess(h.root.Dir(), h.Now(), out)
	if err != nil {
		h.logf("audiocpp: saving the files: %v", err)
		writeErr(w, http.StatusInternalServerError, "saving the files in outputs/ failed: "+err.Error())
		return
	}
	h.logf("audiocpp: saved %s (%d files, %.1f s)", res.Folder, len(res.Files), res.Seconds)
	writeJSON(w, http.StatusOK, res)
}
