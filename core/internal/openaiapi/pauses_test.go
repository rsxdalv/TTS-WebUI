package openaiapi

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/audioenc"
)

// inputs are the "input" of every request the engine got.
func (e *wavEngine) inputs(t *testing.T) []string {
	t.Helper()
	e.mu.Lock()
	defer e.mu.Unlock()
	var out []string
	for _, b := range e.bodies {
		var m struct {
			Input string `json:"input"`
		}
		if err := json.Unmarshal([]byte(b), &m); err != nil {
			t.Fatal(err)
		}
		out = append(out, m.Input)
	}
	return out
}

func pauseFixture(t *testing.T) (*wavEngine, string) {
	t.Helper()
	eng := newWAVEngine(t) // answers one second at 24 kHz to every request
	c := &cfg{doc: section("127.0.0.1", freePort(t), "")}
	_, base := startWith(t, c, nil, 0)
	register(t, base, "m", eng.srv.URL, "")
	return eng, base
}

func TestPauseTagsAreSpokenInStretchesWithSilenceBetween(t *testing.T) {
	eng, base := pauseFixture(t)
	code, hdr, body := speak(t, base, `{"model":"m","input":"[pause:250] Hello. [pause:500] World. [pause:1s]","voice":"v","params":{"seed":1}}`)
	if code != 200 || hdr.Get("Content-Type") != "audio/wav" {
		t.Fatalf("%d %s %s", code, hdr.Get("Content-Type"), body[:min(len(body), 200)])
	}
	if got := strings.Join(eng.inputs(t), "|"); got != "Hello.|World." {
		t.Errorf("the engine was asked for %q", got)
	}
	if last := eng.last(); last["voice"] != "v" || last["params"] == nil || last["response_format"] != "wav" {
		t.Errorf("the request to the engine lost a field: %v", last)
	}
	a, err := audioenc.DecodeWAV(body)
	if err != nil {
		t.Fatal(err)
	}
	// 0.25 s silence, 1 s speech, 0.5 s silence, 1 s speech, 1 s silence.
	if a.Rate != 24000 || a.Frames() != 90000 {
		t.Fatalf("rate %d, %d frames", a.Rate, a.Frames())
	}
	silent := func(from, to int) bool {
		for _, v := range a.Samples[from:to] {
			if v != 0 {
				return false
			}
		}
		return true
	}
	for _, r := range [][2]int{{0, 6000}, {30000, 42000}, {66000, 90000}} {
		if !silent(r[0], r[1]) {
			t.Errorf("samples %v are not silent", r)
		}
	}
	for _, r := range [][2]int{{6000, 30000}, {42000, 66000}} {
		if silent(r[0], r[1]) {
			t.Errorf("samples %v are silent", r)
		}
	}
}

func TestPauseTagsKeepTheAskedFormatAndAStreamIsOneWAV(t *testing.T) {
	_, base := pauseFixture(t)
	code, hdr, body := speak(t, base, `{"model":"m","input":"a [pause:100] b","response_format":"flac"}`)
	if code != 200 || hdr.Get("Content-Type") != "audio/flac" || !strings.HasPrefix(string(body), "fLaC") {
		t.Errorf("flac: %d %s", code, hdr.Get("Content-Type"))
	}
	code, hdr, body = speak(t, base, `{"model":"m","input":"a [pause:100] b","response_format":"flac","stream":true}`)
	if code != 200 || hdr.Get("Content-Type") != "audio/wav" || !strings.HasPrefix(string(body), "RIFF") {
		t.Errorf("stream: %d %s", code, hdr.Get("Content-Type"))
	}
}

func TestPauseTagsPassOnErrorsAndRefuseWhatCannotBeSpoken(t *testing.T) {
	eng, base := pauseFixture(t)
	for _, c := range []struct {
		body, want string
		code       int
	}{
		{`{"model":"m","input":"a [pause:100] boom"}`, "the engine broke", 500},
		{`{"model":"nobody","input":"a [pause:100] b"}`, "does not exist", 404},
		{`{"input":"a [pause:100] b"}`, "the model is required", 400},
		{`{"model":"m","input":"[pause:100]"}`, "no text to speak", 400},
		{`{"model":"m","input":"a [pause:61s] b"}`, "at most 60 seconds", 400},
		{`{"model":"m","input":"a [pause:100] b","response_format":"ogg"}`, "unknown response_format", 400},
	} {
		code, _, body := speak(t, base, c.body)
		if code != c.code || !strings.Contains(string(body), c.want) {
			t.Errorf("%s: %d %s", c.body, code, body)
		}
	}
	before := len(eng.inputs(t))
	if code, _, _ := speak(t, base, `{"model":"m","input":"a [pause] b"}`); code != 200 || len(eng.inputs(t)) != before+1 {
		t.Errorf("a text without a whole tag is sent as it is: %d", code)
	}
}
