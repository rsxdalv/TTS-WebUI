package openaiapi

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
)

// gradioEngine answers like the Gradio app of an engine: upload, call, event
// stream. It keeps what the call carried.
type gradioEngine struct {
	mu       sync.Mutex
	event    string // the whole event stream the GET answers
	uploaded string // filename of the uploaded part
	data     []any  // "data" of the call
	srv      *httptest.Server
}

func newGradioEngine(t *testing.T, stream string) *gradioEngine {
	t.Helper()
	g := &gradioEngine{event: stream}
	g.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		g.mu.Lock()
		defer g.mu.Unlock()
		switch {
		case r.Method == http.MethodPost && r.URL.Path == "/gradio_api/upload":
			if err := r.ParseMultipartForm(1 << 20); err != nil || len(r.MultipartForm.File["files"]) != 1 {
				w.WriteHeader(400)
				return
			}
			g.uploaded = r.MultipartForm.File["files"][0].Filename
			_, _ = io.WriteString(w, `["/tmp/gradio/abc/`+g.uploaded+`"]`)
		case r.Method == http.MethodPost && r.URL.Path == "/gradio_api/call/whisper_transcribe_detailed":
			var in struct {
				Data []any `json:"data"`
			}
			_ = json.NewDecoder(r.Body).Decode(&in)
			g.data = in.Data
			_, _ = io.WriteString(w, `{"event_id":"ev1"}`)
		case r.Method == http.MethodGet && r.URL.Path == "/gradio_api/call/whisper_transcribe_detailed/ev1":
			w.Header().Set("Content-Type", "text/event-stream")
			_, _ = io.WriteString(w, g.event)
		default:
			w.WriteHeader(404)
		}
	}))
	t.Cleanup(g.srv.Close)
	return g
}

func complete(result string) string {
	return "event: heartbeat\ndata: null\n\nevent: complete\ndata: [" + result + "]\n\n"
}

const twoChunks = `{"text":" Hello there. Second one.","model":"openai/whisper-tiny.en","chunks":[` +
	`{"start":0.0,"end":1.5,"text":" Hello there."},{"start":1.5,"end":null,"text":" Second one."}]}`

type fakeSTT struct {
	engine  STTEngine
	none    bool
	base    string
	err     error
	started int
	done    int
}

func (f *fakeSTT) Engine() (STTEngine, bool) { return f.engine, !f.none }
func (f *fakeSTT) Backend(_ context.Context, _ STTEngine) (string, func(), error) {
	f.started++
	if f.err != nil {
		return "", nil, f.err
	}
	return f.base, func() { f.done++ }, nil
}

func newSTT(g *gradioEngine) *fakeSTT {
	return &fakeSTT{base: g.srv.URL, engine: STTEngine{
		Package: "tts_webui_extension.whisper", API: "whisper_transcribe_detailed", Default: "openai/whisper-tiny.en",
	}}
}

// form builds the multipart body of a transcription request.
func form(t *testing.T, fields map[string]string, file string) (string, *bytes.Buffer) {
	t.Helper()
	var b bytes.Buffer
	mw := multipart.NewWriter(&b)
	for k, v := range fields {
		_ = mw.WriteField(k, v)
	}
	if file != "" {
		fw, _ := mw.CreateFormFile("file", file)
		_, _ = fw.Write([]byte("RIFFxxxxWAVE"))
	}
	_ = mw.Close()
	return mw.FormDataContentType(), &b
}

func transcribe(t *testing.T, s *Server, fields map[string]string, file string) *httptest.ResponseRecorder {
	t.Helper()
	ct, body := form(t, fields, file)
	req := httptest.NewRequest(http.MethodPost, "/v1/audio/transcriptions", body)
	req.Header.Set("Content-Type", ct)
	rec := httptest.NewRecorder()
	s.handler().ServeHTTP(rec, req)
	return rec
}

func TestTranscriptionFormats(t *testing.T) {
	g := newGradioEngine(t, complete(twoChunks))
	stt := newSTT(g)
	s := New(Options{STT: stt})
	cases := []struct {
		format, ctype, want string
	}{
		{"", "application/json", `{"text":"Hello there. Second one."}`},
		{"json", "application/json", `{"text":"Hello there. Second one."}`},
		{"text", "text/plain; charset=utf-8", "Hello there. Second one.\n"},
		{"srt", "application/x-subrip; charset=utf-8", "1\n00:00:00,000 --> 00:00:01,500\nHello there.\n\n2\n00:00:01,500 --> 00:00:02,500\nSecond one.\n\n"},
		{"vtt", "text/vtt; charset=utf-8", "WEBVTT\n\n00:00:00.000 --> 00:00:01.500\nHello there.\n\n00:00:01.500 --> 00:00:02.500\nSecond one.\n\n"},
	}
	for _, c := range cases {
		rec := transcribe(t, s, map[string]string{"model": "whisper-1", "response_format": c.format}, "clip.wav")
		if rec.Code != 200 || rec.Header().Get("Content-Type") != c.ctype || rec.Body.String() != c.want {
			t.Errorf("%q: %d %q %q, want %q", c.format, rec.Code, rec.Header().Get("Content-Type"), rec.Body.String(), c.want)
		}
	}
	// verbose_json: the segments, the duration, the language of an English model.
	rec := transcribe(t, s, map[string]string{"response_format": "verbose_json"}, "clip.wav")
	var v struct {
		Task     string  `json:"task"`
		Language string  `json:"language"`
		Duration float64 `json:"duration"`
		Text     string  `json:"text"`
		Segments []struct {
			ID    int     `json:"id"`
			Start float64 `json:"start"`
			End   float64 `json:"end"`
			Text  string  `json:"text"`
		} `json:"segments"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &v); err != nil || rec.Code != 200 {
		t.Fatalf("verbose_json: %d %q", rec.Code, rec.Body.String())
	}
	if v.Task != "transcribe" || v.Language != "english" || v.Duration != 2.5 || v.Text != "Hello there. Second one." ||
		len(v.Segments) != 2 || v.Segments[1].ID != 1 || v.Segments[1].Start != 1.5 || v.Segments[1].End != 2.5 || v.Segments[0].Text != "Hello there." {
		t.Errorf("verbose_json: %+v", v)
	}
	if stt.started != 6 || stt.done != 6 {
		t.Errorf("backend started %d times, released %d", stt.started, stt.done)
	}
}

func TestTranscriptionPassesModelLanguageAndFilename(t *testing.T) {
	g := newGradioEngine(t, complete(twoChunks))
	s := New(Options{STT: newSTT(g)})
	for _, c := range []struct{ model, want string }{
		{"whisper-1", "openai/whisper-tiny.en"},
		{"", "openai/whisper-tiny.en"},
		{"whisper-small.en", "openai/whisper-small.en"},
		{"openai/whisper-large-v3", "openai/whisper-large-v3"},
	} {
		rec := transcribe(t, s, map[string]string{"model": c.model, "language": " de "}, `..\..\evil dir/my clip.mp3`)
		if rec.Code != 200 {
			t.Fatalf("%q: %d %s", c.model, rec.Code, rec.Body.String())
		}
		g.mu.Lock()
		if len(g.data) != 3 || g.data[1] != c.want || g.data[2] != "de" {
			t.Errorf("%q: engine got %v, want model %q and language de", c.model, g.data, c.want)
		}
		if g.uploaded != "my_clip.mp3" {
			t.Errorf("uploaded as %q", g.uploaded)
		}
		fd, _ := g.data[0].(map[string]any)
		if fd["path"] != "/tmp/gradio/abc/my_clip.mp3" {
			t.Errorf("file data %v", fd)
		}
		g.mu.Unlock()
	}
}

func TestTranscriptionEngineErrors(t *testing.T) {
	// A gr.Error carries a message the client may read; anything else does not.
	g := newGradioEngine(t, "event: error\ndata: \"openai/x is English only: it takes no language\"\n\n")
	s := New(Options{STT: newSTT(g)})
	rec := transcribe(t, s, map[string]string{"model": "x"}, "a.wav")
	if rec.Code != 400 || !strings.Contains(rec.Body.String(), "English only") {
		t.Errorf("gr.Error: %d %s", rec.Code, rec.Body.String())
	}
	// What the real engine does: a refusal comes back as data, with its message.
	g = newGradioEngine(t, complete(`{"error":"openai/x is English only: it takes no language"}`))
	s = New(Options{STT: newSTT(g)})
	rec = transcribe(t, s, map[string]string{"language": "de"}, "a.wav")
	if rec.Code != 400 || !strings.Contains(rec.Body.String(), "English only") {
		t.Errorf("refusal as data: %d %s", rec.Code, rec.Body.String())
	}
	g = newGradioEngine(t, "event: error\ndata: null\n\n")
	s = New(Options{STT: newSTT(g)})
	rec = transcribe(t, s, nil, "a.wav")
	if rec.Code != 500 || strings.Contains(rec.Body.String(), "null") {
		t.Errorf("other failure: %d %s", rec.Code, rec.Body.String())
	}
	// The engine cannot be started: 503 with the reason, nothing was uploaded.
	stt := newSTT(g)
	stt.err = errors.New("the engine tts_webui_extension.whisper did not start: boom")
	s = New(Options{STT: stt})
	rec = transcribe(t, s, nil, "a.wav")
	if rec.Code != 503 || !strings.Contains(rec.Body.String(), "boom") || stt.done != 0 {
		t.Errorf("backend error: %d %s", rec.Code, rec.Body.String())
	}
}

func TestTranscriptionBadRequests(t *testing.T) {
	g := newGradioEngine(t, complete(twoChunks))
	s := New(Options{STT: newSTT(g)})
	if rec := transcribe(t, s, map[string]string{"model": "whisper-1"}, ""); rec.Code != 400 || !strings.Contains(rec.Body.String(), "no file") {
		t.Errorf("no file: %d %s", rec.Code, rec.Body.String())
	}
	if rec := transcribe(t, s, map[string]string{"response_format": "docx"}, "a.wav"); rec.Code != 400 || !strings.Contains(rec.Body.String(), "response_format") {
		t.Errorf("format: %d %s", rec.Code, rec.Body.String())
	}
	req := httptest.NewRequest(http.MethodPost, "/v1/audio/transcriptions", strings.NewReader(`{"model":"whisper-1"}`))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	s.handler().ServeHTTP(rec, req)
	if rec.Code != 400 || !strings.Contains(rec.Body.String(), "multipart") {
		t.Errorf("json body: %d %s", rec.Code, rec.Body.String())
	}
}

// Without an engine the Python server answers, with the body as it came.
func TestTranscriptionWithoutAnEngineGoesToThePythonServer(t *testing.T) {
	var got []byte
	var gotCT string
	py := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		got, _ = io.ReadAll(r.Body)
		gotCT = r.Header.Get("Content-Type")
		_, _ = io.WriteString(w, `{"text":"from python"}`)
	}))
	defer py.Close()
	for name, stt := range map[string]STT{"no STT option": nil, "no engine in the catalog": &fakeSTT{none: true}} {
		got = nil
		s := New(Options{STT: stt, LegacyAddr: strings.TrimPrefix(py.URL, "http://")})
		ct, body := form(t, map[string]string{"model": "whisper-1"}, "clip.wav")
		want := body.String()
		req := httptest.NewRequest(http.MethodPost, "/v1/audio/transcriptions", body)
		req.Header.Set("Content-Type", ct)
		rec := httptest.NewRecorder()
		s.handler().ServeHTTP(rec, req)
		if rec.Code != 200 || rec.Body.String() != `{"text":"from python"}` || string(got) != want || gotCT != ct {
			t.Errorf("%s: %d %q (body kept: %v)", name, rec.Code, rec.Body.String(), string(got) == want)
		}
	}
}

func TestTranscriptionNeedsTheKeyLikeTheRest(t *testing.T) {
	g := newGradioEngine(t, complete(twoChunks))
	s := New(Options{STT: newSTT(g), Lookup: func(k string) string {
		if k == "OPENAI_API_KEY" {
			return "secret"
		}
		return ""
	}})
	if rec := transcribe(t, s, nil, "a.wav"); rec.Code != 401 {
		t.Errorf("without key: %d", rec.Code)
	}
}
