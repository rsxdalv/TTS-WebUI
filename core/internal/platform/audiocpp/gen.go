package audiocpp

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"sort"
	"strings"
)

// taskWords is what the model makes, for messages.
func (m Model) taskWords() string {
	if m.task() == "music" {
		return "music"
	}
	return "sound effects"
}

// RequestError is a request the platform refuses before it reaches the server (an option the
// model does not have, a value out of range): the speech route answers it with HTTP 400.
type RequestError string

func (e RequestError) Error() string { return string(e) }

func refuse(format string, a ...any) error { return RequestError(fmt.Sprintf(format, a...)) }

// checkOptions is the request options a caller sent, checked against what the model's spec
// lists: an unknown name, a value of the wrong type or one outside min and max is refused here
// with a message that names the option, instead of reaching the server (which answers a bare
// HTTP 500 for some of them). A model with no Options takes none. An option the spec marks
// required and gives no default (Maya1's instruct) must be there and not blank: a request
// without it is refused here, naming the option, instead of failing in the server.
// JSON numbers arrive as float64; an int option must be whole. The result has the values the
// server gets: numbers stay numbers (the API takes `12` and `true` in request.options).
func (m Model) checkOptions(in map[string]any) (map[string]any, error) {
	if len(in) > 0 && len(m.Options) == 0 {
		return nil, refuse("%q takes no request options", m.ID)
	}
	if err := m.checkRequired(in); err != nil {
		return nil, err
	}
	if len(in) == 0 {
		return nil, nil
	}
	spec := map[string]Option{}
	var names []string
	for _, o := range m.Options {
		spec[o.Name] = o
		names = append(names, o.Name)
	}
	sort.Strings(names)
	out := map[string]any{}
	for k, v := range in {
		o, ok := spec[k]
		if !ok {
			return nil, refuse("%q has no option %q (it has %s)", m.ID, k, strings.Join(names, ", "))
		}
		switch o.Type {
		case "int", "float":
			f, ok := v.(float64)
			if !ok || math.IsNaN(f) || math.IsInf(f, 0) {
				return nil, refuse("option %q is a number", k)
			}
			if o.Type == "int" && f != math.Trunc(f) {
				return nil, refuse("option %q is a whole number", k)
			}
			if o.Min != nil && f < *o.Min {
				return nil, refuse("option %q is at least %v", k, *o.Min)
			}
			if o.Max != nil && f > *o.Max {
				return nil, refuse("option %q is at most %v", k, *o.Max)
			}
			if o.Type == "int" {
				out[k] = int64(f)
			} else {
				out[k] = f
			}
		case "bool":
			b, ok := v.(bool)
			if !ok {
				return nil, refuse("option %q is true or false", k)
			}
			out[k] = b
		default: // string, enum
			s, ok := v.(string)
			if !ok {
				return nil, refuse("option %q is text", k)
			}
			if len(o.Values) > 0 && !contains(o.Values, s) {
				return nil, refuse("option %q is one of %s", k, strings.Join(o.Values, ", "))
			}
			out[k] = s
		}
	}
	return out, nil
}

// checkRequired refuses a request that leaves out a required option which has no default (a
// blank text counts as left out).
func (m Model) checkRequired(in map[string]any) error {
	for _, o := range m.Options {
		if !o.Required || o.Default != nil {
			continue
		}
		v, ok := in[o.Name]
		if s, isText := v.(string); ok && isText && strings.TrimSpace(s) == "" {
			ok = false
		}
		if !ok || v == nil {
			what := ""
			if o.Description != "" {
				what = ": " + o.Description
			}
			return refuse("%q needs the option %q%s", m.ID, o.Name, what)
		}
	}
	return nil
}

func contains(l []string, s string) bool {
	for _, x := range l {
		if x == s {
			return true
		}
	}
	return false
}

// taskBody is the request body of /v1/tasks/run for a prompt: the prompt as "text" (what
// `audiocpp_cli --text` sends) and the model's options in request.options, as the server's
// README says for generic task endpoints.
func taskBody(m Model, prompt string, opts map[string]any, audio, style []byte) []byte {
	req := map[string]any{}
	if strings.TrimSpace(prompt) != "" || !m.accompanies() {
		req["text"] = prompt
	}
	// The track to play along with and the style clip (audio.cpp docs/models/magenta_realtime_3.md:
	// `--audio` and `--voice-ref`; over the API audio_base64 and voice_ref).
	if len(audio) > 0 {
		req["audio_base64"] = base64.StdEncoding.EncodeToString(audio)
	}
	if len(style) > 0 {
		req["voice_ref"] = map[string]any{"type": "base64", "data": base64.StdEncoding.EncodeToString(style)}
	}
	if len(opts) > 0 {
		req["options"] = opts
	}
	b, _ := json.Marshal(map[string]any{"model": m.ID, "request": req})
	return b
}

// generate runs a sound-effect or music model through POST /v1/tasks/run and returns the WAV
// it answers. The result's audio is a Base64 WAV (api.md shows `"audio":"<Base64 WAV>"` in
// the same result object of the stream route; the exact shape of the run route was read from
// that, not seen from a real run). A reply that is the WAV itself is taken as it is.
func (s *Server) generate(ctx context.Context, base string, m Model, prompt string, opts map[string]any, audio, style []byte) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, base+"/v1/tasks/run", bytes.NewReader(taskBody(m, prompt, opts, audio, style)))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := s.client().Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	b, err := io.ReadAll(io.LimitReader(resp.Body, 2*maxPCM+1))
	if err != nil {
		return nil, err
	}
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("the audio.cpp server answered HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(head(b, 4096))))
	}
	if len(b) > 2*maxPCM {
		return nil, errors.New("the clip is longer than 512 MB of audio")
	}
	if len(b) >= 12 && string(b[:4]) == "RIFF" && string(b[8:12]) == "WAVE" {
		return b, nil
	}
	var res struct {
		Audio  string `json:"audio"`
		Result *struct {
			Audio string `json:"audio"`
		} `json:"result"`
		Error struct {
			Message string `json:"message"`
		} `json:"error"`
	}
	if err := json.Unmarshal(b, &res); err != nil {
		return nil, fmt.Errorf("the audio.cpp server's answer is not JSON: %s", head(b, 200))
	}
	if res.Error.Message != "" {
		return nil, fmt.Errorf("the audio.cpp server: %s", res.Error.Message)
	}
	a := res.Audio
	if a == "" && res.Result != nil {
		a = res.Result.Audio
	}
	if i := strings.Index(a, ","); strings.HasPrefix(a, "data:") && i > 0 {
		a = a[i+1:]
	}
	if a == "" {
		return nil, fmt.Errorf("the audio.cpp server's answer has no audio: %s", head(b, 300))
	}
	wav, err := base64.StdEncoding.DecodeString(a)
	if err != nil {
		return nil, fmt.Errorf("the audio.cpp server's audio is not Base64: %w", err)
	}
	return wav, nil
}

func head(b []byte, n int) []byte {
	if len(b) > n {
		return b[:n]
	}
	return b
}

// checkAccompaniment is what a request may carry beyond a prompt: only a music model that
// listens takes a track, and the style clip of one is a WAV like any reference. The track is
// checked as process checks its input (a WAV, not empty, not longer than MaxProcessAudio). The
// server refuses a duration with a track (the track sets the length) with a bare error, so it
// is refused here, by name.
func (m Model) checkAccompaniment(r SpeakRequest) error {
	if len(r.Audio) == 0 {
		return nil
	}
	if !m.accompanies() {
		return refuse("%q makes %s from a prompt: it takes no audio to play along with", m.ID, m.taskWords())
	}
	if len(r.Audio) > MaxProcessAudio {
		return refuse("the track is %d MB: at most %d MB (about 4 minutes of stereo CD audio) is taken", len(r.Audio)>>20, MaxProcessAudio>>20)
	}
	w, err := readPCM16(r.Audio)
	if err != nil {
		return refuse("the track: %v", err)
	}
	if w.frames() == 0 {
		return refuse("the track has no samples")
	}
	if _, set := r.Options["duration_sec"]; set {
		return refuse("duration_sec is for a run with no track: with one, the track sets the length")
	}
	return nil
}
