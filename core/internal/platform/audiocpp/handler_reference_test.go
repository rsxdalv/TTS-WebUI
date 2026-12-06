package audiocpp

import (
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func speechPost(t *testing.T, h *Handler, body map[string]any) *httptest.ResponseRecorder {
	t.Helper()
	b, _ := json.Marshal(body)
	r := httptest.NewRequest(http.MethodPost, Prefix+"speech", strings.NewReader(string(b)))
	r.RemoteAddr = "127.0.0.1:5000"
	r.Header.Set("Content-Type", "application/json")
	r.Header.Set(TokenHeader, "tok")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

// The speech route takes the reference clip as base64 (or a data: URI), hands it to the
// server in place of the voice, and says plainly what is wrong with one that is not base64.
func TestTheSpeechRouteTakesAReferenceClip(t *testing.T) {
	m := Model{Package: "audiocpp_fake", ID: "fake", Dir: "fake", GGUF: "m.gguf", Family: "x", SampleRate: 24000, Clone: true, ReferenceText: "optional",
		Voices: []string{"alba"}, DefaultVoice: "alba", Files: []File{{"m.gguf", "https://x/m.gguf", strings.Repeat("a", 64), 3}}}
	s, _ := serverFixtureFor(t, "", m)
	h := NewHandler(s.root, "tok", nil)
	wav := base64.StdEncoding.EncodeToString([]byte("RIFFxxxxWAVEref"))

	for name, ref := range map[string]string{"plain base64": wav, "a data URI": "data:audio/wav;base64," + wav} {
		w := speechPost(t, h, map[string]any{"model": "fake", "input": "hello", "voice": "alba", "reference": ref, "reference_text": "what was said"})
		var res Result
		if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &res) != nil || res.Voice != "reference clip" || res.Seconds <= 0 {
			t.Errorf("%s: HTTP %d %s", name, w.Code, w.Body.String())
		}
	}
	if w := speechPost(t, h, map[string]any{"model": "fake", "input": "hello", "reference": "this is *not* base64"}); w.Code != 400 || !strings.Contains(w.Body.String(), "not base64") {
		t.Errorf("a bad reference: HTTP %d %s", w.Code, w.Body.String())
	}
	if w := speechPost(t, h, map[string]any{"model": "fake", "input": "hello", "reference": base64.StdEncoding.EncodeToString([]byte("not a wav at all"))}); w.Code != 502 || !strings.Contains(w.Body.String(), "not a WAV") {
		t.Errorf("a reference that is not a WAV: HTTP %d %s", w.Code, w.Body.String())
	}
	big := base64.StdEncoding.EncodeToString(make([]byte, 7<<20)) // under the 8 MiB body limit, over the 5 MiB clip limit
	if w := speechPost(t, h, map[string]any{"model": "fake", "input": "hello", "reference": big}); w.Code == 200 {
		t.Errorf("a 7 MB reference was accepted: %s", w.Body.String())
	}
	// Without a reference nothing changes: the voice is the model's own.
	if w := speechPost(t, h, map[string]any{"model": "fake", "input": "hello", "voice": "alba"}); w.Code != 200 {
		t.Errorf("no reference: HTTP %d %s", w.Code, w.Body.String())
	}
}

// A sound-effect model takes its prompt as `input` and its options as `options`; a bad option
// is the caller's mistake (400), and the clip is saved like any other.
func TestTheSpeechRouteRunsASoundModelWithOptions(t *testing.T) {
	s, _ := serverFixtureFor(t, "", sfxModel())
	h := NewHandler(s.root, "tok", nil)
	w := speechPost(t, h, map[string]any{"model": "fakesfx", "input": "a door slams", "options": map[string]any{"duration_sec": 1.5}})
	var res Result
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &res) != nil || res.Seconds < 1.49 || res.Seconds > 1.51 || res.Wav == "" || res.Model != "fakesfx" {
		t.Fatalf("HTTP %d %s", w.Code, w.Body.String())
	}
	for _, o := range []map[string]any{{"duration_sec": 99}, {"volume": 3}, {"num_steps": 1.5}} {
		if w := speechPost(t, h, map[string]any{"model": "fakesfx", "input": "x", "options": o}); w.Code != 400 {
			t.Errorf("%v: HTTP %d %s", o, w.Code, w.Body.String())
		}
	}
	if w := speechPost(t, h, map[string]any{"model": "fakesfx", "input": "x", "voice": "alba"}); w.Code != 400 {
		t.Errorf("a voice for a sound model: HTTP %d %s", w.Code, w.Body.String())
	}
}
