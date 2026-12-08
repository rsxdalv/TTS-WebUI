package audiocpp

import (
	"encoding/base64"
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"strings"
	"time"
)

// fakeAudioTask answers POST /v1/tasks/run for a model whose configured task is "vc" or
// "sep" (server_test.go calls it), as audio.cpp's generic task route does for them:
//
//   - the input is request.audio_base64 (a WAV), and a vc model needs request.voice_ref
//     {"type":"base64","data":<WAV>} (HTTP 400 without one);
//   - vc answers one "audio" (Base64 WAV, 22.05 kHz mono) as long as the input times
//     options.duration_scale (default 1), so a test sees the option arrive;
//   - sep answers named_audio_outputs "vocals" (at the sample rate the input arrived with, so a
//     test sees whether it was converted), "drums.wav", "Other Stem!" and a second "vocals", each
//     as long as the input;
//   - options.seed 999 never finishes (a cancel test).
func fakeAudioTask(w http.ResponseWriter, r *http.Request, task string, raw []byte) {
	var req struct {
		Request struct {
			AudioBase64 string `json:"audio_base64"`
			VoiceRef    struct {
				Type, Data string
			} `json:"voice_ref"`
			ReferenceText string         `json:"reference_text"`
			Options       map[string]any `json:"options"`
		} `json:"request"`
	}
	bad := func(format string, a ...any) {
		w.WriteHeader(http.StatusBadRequest)
		fmt.Fprintf(w, `{"error":{"message":%q}}`, fmt.Sprintf(format, a...))
	}
	if err := json.Unmarshal(raw, &req); err != nil {
		bad("fake: bad JSON")
		return
	}
	b, err := base64.StdEncoding.DecodeString(req.Request.AudioBase64)
	if err != nil || len(b) == 0 {
		bad("fake: audio_base64 must contain a valid Base64-encoded WAV")
		return
	}
	in, err := readPCM16(b)
	if err != nil {
		bad("fake: %v", err)
		return
	}
	if task == "vc" {
		ref, err := base64.StdEncoding.DecodeString(req.Request.VoiceRef.Data)
		if req.Request.VoiceRef.Type != "base64" || err != nil || !strings.HasPrefix(string(ref), "RIFF") {
			bad("fake: vc needs a voice_ref")
			return
		}
		if req.Request.ReferenceText != "" && req.Request.ReferenceText != "what was said" {
			bad("fake: reference_text %q", req.Request.ReferenceText)
			return
		}
	} else if req.Request.VoiceRef.Data != "" {
		bad("fake: sep takes no voice_ref")
		return
	}
	if seed, _ := req.Request.Options["seed"].(float64); seed == 999 {
		select {
		case <-time.After(30 * time.Second):
		case <-r.Context().Done():
		}
		return
	}
	secs := float64(in.frames()) / float64(in.Rate)
	w.Header().Set("Content-Type", "application/json")
	if task == "vc" {
		if s, ok := req.Request.Options["duration_scale"].(float64); ok {
			secs *= s
		}
		out := tone(22050, 1, secs)
		fmt.Fprintf(w, `{"audio":%q,"sample_rate":22050,"channels":1}`, base64.StdEncoding.EncodeToString(out.bytes()))
		return
	}
	enc := func(rate int) string { return base64.StdEncoding.EncodeToString(tone(rate, 2, secs).bytes()) }
	fmt.Fprintf(w, `{"named_audio_outputs":[{"id":"vocals","audio":%q,"sample_rate":%d,"channels":2},`+
		`{"id":"drums.wav","audio":%q},{"id":"Other Stem!","audio":%q},{"id":"vocals","audio":%q}]}`,
		enc(in.Rate), in.Rate, enc(44100), enc(44100), enc(44100))
}

// tone is secs seconds of a 440 Hz sine, ch channels.
func tone(rate, ch int, secs float64) pcm16 {
	n := int(math.Round(secs * float64(rate)))
	w := pcm16{Rate: rate, Channels: ch, Samples: make([]int16, n*ch)}
	for i := 0; i < n; i++ {
		v := int16(8000 * math.Sin(2*math.Pi*440*float64(i)/float64(rate)))
		for c := 0; c < ch; c++ {
			w.Samples[i*ch+c] = v
		}
	}
	return w
}
