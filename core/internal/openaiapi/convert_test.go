package openaiapi

import (
	"encoding/json"
	"io"
	"math"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/audioenc"
)

// wavEngine is a fake engine that answers a real one-second 24 kHz WAV, and
// remembers the request bodies it got.
type wavEngine struct {
	srv    *httptest.Server
	mu     sync.Mutex
	bodies []string
}

func newWAVEngine(t *testing.T) *wavEngine {
	t.Helper()
	pcm := make([]int16, 24000)
	for i := range pcm {
		pcm[i] = int16(8000 * math.Sin(2*math.Pi*440*float64(i)/24000))
	}
	wav, err := audioenc.Encode(audioenc.WAV, audioenc.Audio{Rate: 24000, Channels: 1, Samples: pcm})
	if err != nil {
		t.Fatal(err)
	}
	e := &wavEngine{}
	e.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		e.mu.Lock()
		e.bodies = append(e.bodies, string(b))
		e.mu.Unlock()
		if strings.Contains(string(b), `"input":"boom"`) {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(500)
			_, _ = io.WriteString(w, `{"detail":"the engine broke"}`)
			return
		}
		w.Header().Set("Content-Type", "audio/wav")
		_, _ = w.Write(wav)
	}))
	t.Cleanup(e.srv.Close)
	return e
}

func (e *wavEngine) last() map[string]any {
	e.mu.Lock()
	defer e.mu.Unlock()
	var m map[string]any
	_ = json.Unmarshal([]byte(e.bodies[len(e.bodies)-1]), &m)
	return m
}

func speak(t *testing.T, base, body string) (int, http.Header, []byte) {
	t.Helper()
	resp, err := http.Post(base+"/v1/audio/speech", "application/json", strings.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(resp.Body)
	return resp.StatusCode, resp.Header, b
}

func TestAFormatIsMadeHereAndTheEngineIsAskedForWAV(t *testing.T) {
	eng := newWAVEngine(t)
	c := &cfg{doc: section("127.0.0.1", freePort(t), "")}
	_, base := startWith(t, c, "", nil, 0)
	register(t, base, "mms", eng.srv.URL, "")

	for format, want := range map[string]struct{ magic, ctype string }{
		"flac": {"fLaC", "audio/flac"},
		"opus": {"OggS", "audio/ogg"},
		"pcm":  {"", "audio/pcm"},
	} {
		code, h, b := speak(t, base, `{"model":"mms","input":"hi","voice":"v","speed":1.5,"response_format":"`+format+`"}`)
		if code != 200 || h.Get("Content-Type") != want.ctype {
			t.Fatalf("%s: %d %q", format, code, h.Get("Content-Type"))
		}
		if want.magic != "" && !strings.HasPrefix(string(b), want.magic) {
			t.Errorf("%s: starts %q", format, b[:4])
		}
		if format == "pcm" && len(b) != 48000 {
			t.Errorf("pcm is %d bytes, want 48000 (1 s of 24 kHz 16-bit)", len(b))
		}
		sent := eng.last()
		if sent["response_format"] != "wav" || sent["voice"] != "v" || sent["speed"] != 1.5 {
			t.Errorf("%s: the engine was sent %v: WAV was asked for, the rest must be as the client sent it", format, sent)
		}
		if !strings.HasSuffix(h.Get("Content-Disposition"), "."+format) {
			t.Errorf("%s: Content-Disposition %q", format, h.Get("Content-Disposition"))
		}
	}
}

func TestMP3AndAACNeedAnFFmpegElseTheAnswerIsWAV(t *testing.T) {
	eng := newWAVEngine(t)
	c := &cfg{doc: section("127.0.0.1", freePort(t), "")}
	_, base := startWith(t, c, "", nil, 0)
	register(t, base, "mms", eng.srv.URL, "")
	for _, format := range []string{"mp3", "aac"} {
		code, h, b := speak(t, base, `{"model":"mms","input":"hi","response_format":"`+format+`"}`)
		if code != 200 || h.Get("Content-Type") != "audio/wav" || !strings.HasPrefix(string(b), "RIFF") {
			t.Errorf("%s without ffmpeg: %d %q %q", format, code, h.Get("Content-Type"), b[:4])
		}
	}

	ff := os.Getenv("TTS_TEST_FFMPEG")
	if ff == "" {
		ff = audioenc.FindFFmpeg(t.TempDir())
	}
	if ff == "" {
		t.Skip("no ffmpeg on this machine for the real mp3 and aac")
	}
	c2 := &cfg{doc: section("127.0.0.1", freePort(t), "")}
	s := New(Options{Config: c2, FFmpeg: func() string { return ff }, Lookup: func(string) string { return "" }})
	st, err := s.Start()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { s.Stop() })
	base2 := "http://" + st.Bound
	register(t, base2, "mms", eng.srv.URL, "")
	for format, ctype := range map[string]string{"mp3": "audio/mpeg", "aac": "audio/aac"} {
		code, h, b := speak(t, base2, `{"model":"mms","input":"hi","response_format":"`+format+`"}`)
		if code != 200 || h.Get("Content-Type") != ctype || len(b) < 1000 || b[0] != 0xFF && !strings.HasPrefix(string(b), "ID3") {
			t.Errorf("%s with ffmpeg: %d %q, %d bytes", format, code, h.Get("Content-Type"), len(b))
		}
	}
}

func TestStreamingAndWAVAreNotTouched(t *testing.T) {
	eng := newWAVEngine(t)
	c := &cfg{doc: section("127.0.0.1", freePort(t), "")}
	_, base := startWith(t, c, "", nil, 0)
	register(t, base, "mms", eng.srv.URL, "")
	for _, body := range []string{
		`{"model":"mms","input":"hi","response_format":"flac","stream":true}`,
		`{"model":"mms","input":"hi","response_format":"wav"}`,
		`{"model":"mms","input":"hi"}`,
		`{"model":"mms","input":"hi","response_format":"nonsense"}`,
	} {
		code, h, b := speak(t, base, body)
		if code != 200 || h.Get("Content-Type") != "audio/wav" || !strings.HasPrefix(string(b), "RIFF") {
			t.Errorf("%s: %d %q", body, code, h.Get("Content-Type"))
		}
		var sent, want map[string]any
		_ = json.Unmarshal([]byte(eng.bodies[len(eng.bodies)-1]), &sent)
		_ = json.Unmarshal([]byte(body), &want)
		if len(sent) != len(want) || sent["response_format"] != want["response_format"] || sent["stream"] != want["stream"] {
			t.Errorf("%s: the engine was sent %v: the request must pass as it is", body, sent)
		}
	}
}

func TestAnEnginesErrorIsPassedOnWhateverFormatWasAsked(t *testing.T) {
	eng := newWAVEngine(t)
	c := &cfg{doc: section("127.0.0.1", freePort(t), "")}
	_, base := startWith(t, c, "", nil, 0)
	register(t, base, "mms", eng.srv.URL, "")
	code, h, b := speak(t, base, `{"model":"mms","input":"boom","response_format":"flac"}`)
	if code != 500 || h.Get("Content-Type") != "application/json" || string(b) != `{"detail":"the engine broke"}` {
		t.Errorf("%d %q %q", code, h.Get("Content-Type"), b)
	}
}

func TestV1ModelsIsTheOpenAIList(t *testing.T) {
	fe := &fakeEngines{models: []string{"mms", "kokoro"}}
	c := &cfg{doc: section("127.0.0.1", freePort(t), "k")}
	_, base := startWith(t, c, "", fe, 0)
	register(t, base, "extra", newEngine(t, "", nil).srv.URL, "") // a live engine: a dead one is not listed
	auth := map[string]string{"Authorization": "Bearer k"}

	if code, _ := do(t, "GET", base+"/v1/models", "", nil); code != 401 {
		t.Errorf("/v1/models without the key: %d", code)
	}
	code, body := do(t, "GET", base+"/v1/models", "", auth)
	var list struct {
		Object string
		Data   []struct {
			ID      string `json:"id"`
			Object  string `json:"object"`
			OwnedBy string `json:"owned_by"`
		}
	}
	if err := json.Unmarshal([]byte(body), &list); err != nil || code != 200 || list.Object != "list" {
		t.Fatalf("%d %s", code, body)
	}
	var ids []string
	for _, m := range list.Data {
		if m.Object != "model" || m.OwnedBy == "" {
			t.Errorf("model %+v", m)
		}
		ids = append(ids, m.ID)
	}
	if strings.Join(ids, ",") != "mms,kokoro,extra" {
		t.Errorf("ids %v", ids)
	}
	if code, body := do(t, "GET", base+"/v1/models/kokoro", "", auth); code != 200 || !strings.Contains(body, `"id":"kokoro"`) {
		t.Errorf("one model: %d %s", code, body)
	}
	if code, body := do(t, "GET", base+"/v1/models/nope", "", auth); code != 404 || !strings.Contains(body, "does not exist") {
		t.Errorf("unknown model: %d %s", code, body)
	}
}
