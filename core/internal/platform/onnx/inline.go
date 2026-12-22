package onnx

import (
	"encoding/base64"
	"net/http"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/audiocpp"
)

// InlineClip is the answer of POST speech with "inline": true: the WAV itself, as
// base64, and nothing saved. The MCP tools ask for it; the host decides about History.
type InlineClip struct {
	Audio   string  `json:"audio"`
	Seconds float64 `json:"seconds"`
	Bytes   int     `json:"bytes"`
}

func writeInline(w http.ResponseWriter, wav []byte) {
	// the length is only for the note: a clip that cannot be read for it is still sent
	_, secs, _ := audiocpp.ConvertWAV(wav, 0, true)
	writeJSON(w, http.StatusOK, InlineClip{Audio: base64.StdEncoding.EncodeToString(wav), Seconds: secs, Bytes: len(wav)})
}
