package audiocpp

import (
	"context"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform"
)

// TestMain makes the test binary a stand-in for audiocpp_server when it is run
// with AUDIOCPP_FAKE=1: it reads --config, serves /health and a streamed
// /v1/audio/speech, and is busy while a stream is open (503 for a request that
// brings busy_timeout_ms). AUDIOCPP_FAKE_MODE=stubborn makes it ignore a closed
// stream and stay busy for 30 s, like a non-streaming model does.
func TestMain(m *testing.M) {
	if os.Getenv("AUDIOCPP_FAKE") == "1" {
		fakeServer()
		return
	}
	os.Exit(m.Run())
}

func fakeServer() {
	var conf struct {
		Port   int `json:"port"`
		Models []struct {
			ID, Path, Mode, Task string
		} `json:"models"`
	}
	for i, a := range os.Args {
		if a == "--config" {
			b, _ := os.ReadFile(os.Args[i+1])
			_ = json.Unmarshal(b, &conf)
		}
	}
	var busy atomic.Bool
	mux := http.NewServeMux()
	mux.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) { fmt.Fprint(w, `{"status":"ok"}`) })
	// POST /v1/tasks/run, as audio.cpp's sfx and music models take it: the configured task must
	// be "gen", the prompt is request.text, the options are request.options. The clip is
	// duration_sec seconds long (so a test sees the option arrive), 48 kHz mono, or 44.1 kHz
	// stereo when the prompt says "stereo"; a prompt with "slow" never finishes.
	mux.HandleFunc("/v1/tasks/run", func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Model   string `json:"model"`
			Request struct {
				Text    string         `json:"text"`
				Options map[string]any `json:"options"`
			} `json:"request"`
		}
		raw, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(raw, &req)
		task := ""
		for _, m := range conf.Models {
			if m.ID == req.Model {
				task = m.Task
			}
		}
		if task == "asr" { // audio in, text out (transcribe_test.go)
			fakeTranscribe(w, r, raw)
			return
		}
		if task == "vc" || task == "sep" { // audio in (audiotask_fake_test.go)
			fakeAudioTask(w, r, task, raw)
			return
		}
		if task != "gen" || req.Request.Text == "" {
			w.WriteHeader(http.StatusBadRequest)
			fmt.Fprintf(w, `{"error":{"message":"fake: model %q task %q text %q"}}`, req.Model, task, req.Request.Text)
			return
		}
		if strings.Contains(req.Request.Text, "slow") {
			select {
			case <-time.After(30 * time.Second):
			case <-r.Context().Done():
			}
			return
		}
		secs, _ := req.Request.Options["duration_sec"].(float64)
		if secs == 0 {
			secs = 1
		}
		rate, ch := 48000, 1
		if strings.Contains(req.Request.Text, "stereo") {
			rate, ch = 44100, 2
		}
		pcm := make([]byte, int(secs*float64(rate))*2*ch)
		wav := pcmWAV(pcm, rate)
		binary.LittleEndian.PutUint16(wav[22:24], uint16(ch))
		binary.LittleEndian.PutUint32(wav[28:32], uint32(rate*2*ch))
		binary.LittleEndian.PutUint16(wav[32:34], uint16(2*ch))
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprintf(w, `{"audio":%q,"sample_rate":%d,"channels":%d}`, base64.StdEncoding.EncodeToString(wav), rate, ch)
	})
	mux.HandleFunc("/v1/audio/speech", func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Model, Input, Voice string
			BusyTimeoutMS       int    `json:"busy_timeout_ms"`
			ResponseFormat      string `json:"response_format"`
			VoiceRef            struct {
				Type, Data string
			} `json:"voice_ref"`
			ReferenceText string         `json:"reference_text"`
			Options       map[string]any `json:"options"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		// AUDIOCPP_FAKE_WANTOPT=name=value: the request must carry options.name == value (the
		// options object of api.md), else HTTP 400 naming what arrived.
		if want := os.Getenv("AUDIOCPP_FAKE_WANTOPT"); want != "" {
			k, v, _ := strings.Cut(want, "=")
			if got := fmt.Sprint(req.Options[k]); got != v {
				w.WriteHeader(http.StatusBadRequest)
				fmt.Fprintf(w, `{"error":{"message":"fake: options = %v"}}`, req.Options)
				return
			}
		}
		// AUDIOCPP_FAKE_NEEDREF=1: a cloning-only model, like XTTS v2.
		if os.Getenv("AUDIOCPP_FAKE_NEEDREF") == "1" && req.VoiceRef.Data == "" {
			w.WriteHeader(http.StatusInternalServerError)
			fmt.Fprint(w, `{"error":{"message":"fake_clone: voice cloning requires a reference WAV (--voice-ref)"}}`)
			return
		}
		if req.VoiceRef.Data != "" {
			wav, err := base64.StdEncoding.DecodeString(req.VoiceRef.Data)
			if req.VoiceRef.Type != "base64" || err != nil || string(wav) != "RIFFxxxxWAVEref" || req.Voice != "" {
				w.WriteHeader(http.StatusBadRequest)
				fmt.Fprintf(w, `{"error":{"message":"bad reference: type %q voice %q"}}`, req.VoiceRef.Type, req.Voice)
				return
			}
			if os.Getenv("AUDIOCPP_FAKE_NOTEXT") == "1" {
				if req.ReferenceText != "" {
					w.WriteHeader(http.StatusInternalServerError)
					fmt.Fprint(w, `{"error":{"message":"unknown request option: reference_text"}}`)
					return
				}
			} else if req.ReferenceText != "what was said" {
				w.WriteHeader(http.StatusBadRequest)
				fmt.Fprint(w, `{"error":{"message":"the transcript did not arrive"}}`)
				return
			}
		}
		if busy.Load() {
			wait := time.Duration(req.BusyTimeoutMS) * time.Millisecond
			time.Sleep(wait)
			if busy.Load() {
				w.WriteHeader(http.StatusServiceUnavailable)
				fmt.Fprint(w, `{"error":{"code":"server_busy"}}`)
				return
			}
		}
		if req.ResponseFormat == "wav" {
			rate := 22050
			if v, err := strconv.Atoi(os.Getenv("AUDIOCPP_FAKE_RATE")); err == nil {
				rate = v
			}
			w.Header().Set("Content-Type", "audio/wav")
			w.Write(pcmWAV(make([]byte, 2*rate/2), rate)) // half a second
			return
		}
		if req.Voice == "broken" {
			w.Header().Set("Content-Type", "text/event-stream")
			fmt.Fprint(w, "data: {\"type\":\"error\",\"error\":{\"message\":\"failed to open safetensors file\"}}\n\n")
			return
		}
		busy.Store(true)
		defer busy.Store(false)
		w.Header().Set("Content-Type", "text/event-stream")
		fl := w.(http.Flusher)
		n := 5
		if strings.Contains(req.Input, "long") {
			n = 100000
		}
		pcm := make([]byte, 3840)
		for i := range pcm {
			pcm[i] = byte(i)
		}
		enc := base64.StdEncoding.EncodeToString(pcm)
		stubborn := os.Getenv("AUDIOCPP_FAKE_MODE") == "stubborn"
		deadline := time.Now().Add(30 * time.Second)
		for i := 0; i < n; i++ {
			fmt.Fprintf(w, "data: {\"type\":\"speech.audio.delta\",\"audio\":%q}\n\n", enc)
			fl.Flush()
			time.Sleep(10 * time.Millisecond)
			if r.Context().Err() != nil {
				if !stubborn {
					return
				}
				for time.Now().Before(deadline) {
					time.Sleep(50 * time.Millisecond)
				}
				return
			}
		}
		fmt.Fprint(w, "data: {\"type\":\"speech.audio.done\"}\n\ndata: [DONE]\n\n")
	})
	srv := &http.Server{Addr: "127.0.0.1:" + strconv.Itoa(conf.Port), Handler: mux}
	if err := srv.ListenAndServe(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

// serverFixture is an install folder with the fake server as audiocpp_server and
// one installed model.
func serverFixture(t *testing.T, mode string) (*Server, Model) {
	m := Model{Package: "audiocpp_fake", ID: "fake", Dir: "fake", GGUF: "m.gguf", Family: "pocket_tts", SampleRate: 24000,
		Voices: []string{"alba", "broken"}, DefaultVoice: "alba", Files: []File{{"m.gguf", "https://x/m.gguf", strings.Repeat("a", 64), 3}}}
	return serverFixtureFor(t, mode, m)
}

func serverFixtureFor(t *testing.T, mode string, m Model) (*Server, Model) {
	t.Helper()
	root, _ := paths.New(t.TempDir())
	exe, _ := os.Executable()
	p := New(Options{Root: root, Models: []Model{m}})
	if err := os.MkdirAll(p.BinDir(), 0o755); err != nil {
		t.Fatal(err)
	}
	b, _ := os.ReadFile(exe)
	if err := os.WriteFile(p.ServerPath(), b, 0o755); err != nil {
		t.Fatal(err)
	}
	st, _ := json.Marshal(State{Name: Name, Version: Version, Row: RowCPU})
	os.WriteFile(p.stateFile(), st, 0o644)
	dir := p.ModelDir(m)
	os.MkdirAll(dir, 0o755)
	os.WriteFile(filepath.Join(dir, "m.gguf"), []byte("abc"), 0o644)
	os.WriteFile(filepath.Join(dir, ModelFile), []byte("{}"), 0o644)
	t.Setenv("AUDIOCPP_FAKE", "1")
	t.Setenv("AUDIOCPP_FAKE_MODE", mode)
	s := &Server{root: root, Models: []Model{m}, ReadyTimeout: 20 * time.Second, SettleTimeout: 2 * time.Second}
	regMu.Lock()
	registry[root.Dir()] = s
	regMu.Unlock()
	t.Cleanup(func() {
		s.Stop()
		regMu.Lock()
		delete(registry, root.Dir())
		regMu.Unlock()
	})
	return s, m
}

func TestSpeakReturnsAWavOfWhatTheServerStreamed(t *testing.T) {
	s, _ := serverFixture(t, "")
	clip, err := s.Speak(context.Background(), SpeakRequest{Model: "fake", Input: "hello"})
	if err != nil {
		t.Fatal(err)
	}
	if got := binary.LittleEndian.Uint32(clip.WAV[24:28]); got != 24000 {
		t.Errorf("sample rate %d", got)
	}
	if want := 5 * 1920.0 / 24000; clip.Seconds < want-1e-6 || clip.Seconds > want+1e-6 {
		t.Errorf("seconds = %v, want %v", clip.Seconds, want)
	}
	if string(clip.WAV[:4]) != "RIFF" || len(clip.WAV) != 44+5*3840 {
		t.Errorf("wav: %q %d bytes", clip.WAV[:4], len(clip.WAV))
	}
	if in := s.Info(); !in.Running || len(in.Models) != 1 || in.Models[0] != "fake" {
		t.Errorf("info = %+v", in)
	}
}

func TestSpeakRefusesWhatItCanTell(t *testing.T) {
	s, _ := serverFixture(t, "")
	for _, c := range []struct {
		req  SpeakRequest
		want string
	}{
		{SpeakRequest{Model: "nope", Input: "x"}, "not an audio.cpp model"},
		{SpeakRequest{Model: "fake", Input: "  "}, "text is empty"},
		{SpeakRequest{Model: "fake", Input: "x", Voice: "zed"}, `no voice "zed"`},
		{SpeakRequest{Model: "fake", Input: "x", Voice: "broken"}, "failed to open safetensors"},
	} {
		if _, err := s.Speak(context.Background(), c.req); err == nil || !strings.Contains(err.Error(), c.want) {
			t.Errorf("%+v: err = %v, want %q", c.req, err, c.want)
		}
	}
}

func TestNoModelOrNoPlatformIsSaidBeforeAnythingStarts(t *testing.T) {
	root, _ := paths.New(t.TempDir())
	s := &Server{root: root, Models: []Model{{Package: "p", ID: "fake", Voices: []string{"a"}, DefaultVoice: "a"}}}
	if _, err := s.Speak(context.Background(), SpeakRequest{Model: "fake", Input: "x"}); err == nil || !strings.Contains(err.Error(), "not installed") {
		t.Errorf("err = %v", err)
	}
	if s.Info().Running {
		t.Error("something started")
	}
}

func TestCancelStopsTheRunAndTheNextOneWorksOnTheSameServer(t *testing.T) {
	s, _ := serverFixture(t, "")
	res := make(chan error, 1)
	go func() {
		_, err := s.Speak(context.Background(), SpeakRequest{Model: "fake", Input: "long text"})
		res <- err
	}()
	waitFor(t, func() bool { return s.Info().Busy && s.Info().Running })
	time.Sleep(300 * time.Millisecond) // the stream is flowing
	pid := s.Info().Pid
	cr := s.Cancel()
	if !cr.Cancelled || cr.ServerStopped {
		t.Fatalf("cancel = %+v", cr)
	}
	if err := <-res; !errors.Is(err, ErrCancelled) {
		t.Fatalf("Speak = %v", err)
	}
	if s.Info().Busy {
		t.Error("still busy after the cancel")
	}
	if _, err := s.Speak(context.Background(), SpeakRequest{Model: "fake", Input: "short"}); err != nil {
		t.Fatal(err)
	}
	if s.Info().Pid != pid {
		t.Error("the server was restarted: the stream's close should have been enough")
	}
}

func TestCancelStopsTheServerWhenTheRunDoesNotStop(t *testing.T) {
	s, _ := serverFixture(t, "stubborn")
	res := make(chan error, 1)
	go func() {
		_, err := s.Speak(context.Background(), SpeakRequest{Model: "fake", Input: "long text"})
		res <- err
	}()
	waitFor(t, func() bool { return s.Info().Busy && s.Info().Running })
	time.Sleep(300 * time.Millisecond)
	pid := s.Info().Pid
	cr := s.Cancel()
	if !cr.Cancelled || !cr.ServerStopped {
		t.Fatalf("cancel = %+v", cr)
	}
	if err := <-res; !errors.Is(err, ErrCancelled) {
		t.Fatalf("Speak = %v", err)
	}
	if s.Info().Running {
		t.Error("the server is still running")
	}
	if _, err := s.Speak(context.Background(), SpeakRequest{Model: "fake", Input: "short"}); err != nil {
		t.Fatal(err)
	}
	if s.Info().Pid == pid {
		t.Error("the next generation did not start a new server")
	}
}

func TestASecondGenerationAtOnceIsRefusedAndCancelWithNothingRunningSaysSo(t *testing.T) {
	s, _ := serverFixture(t, "")
	if cr := s.Cancel(); cr.Cancelled {
		t.Errorf("cancel with nothing running: %+v", cr)
	}
	go s.Speak(context.Background(), SpeakRequest{Model: "fake", Input: "long text"})
	waitFor(t, func() bool { return s.Info().Busy })
	if _, err := s.Speak(context.Background(), SpeakRequest{Model: "fake", Input: "x"}); !errors.Is(err, ErrBusy) {
		t.Errorf("err = %v", err)
	}
	s.Cancel()
}

func TestRemovingAModelStopsTheServerFirst(t *testing.T) {
	s, m := serverFixture(t, "")
	if _, err := s.Speak(context.Background(), SpeakRequest{Model: "fake", Input: "x"}); err != nil {
		t.Fatal(err)
	}
	if !s.Info().Running {
		t.Fatal("the server is not running")
	}
	p := New(Options{Root: s.root, Models: []Model{m}})
	if !p.Remove(context.Background(), platform.Entry{Package: m.Package}, func(string) {}) {
		t.Fatal("Remove failed")
	}
	if s.Info().Running {
		t.Error("the server still runs after the model was removed")
	}
	if _, err := os.Stat(p.ModelDir(m)); err == nil {
		t.Error("the model folder is still there")
	}
}

func waitFor(t *testing.T, cond func() bool) {
	t.Helper()
	for i := 0; i < 200; i++ {
		if cond() {
			return
		}
		time.Sleep(50 * time.Millisecond)
	}
	t.Fatal("condition not met in 10 s")
}

// A model in offline mode has no stream: the clip is asked for as a WAV and the rate is
// the one in its header (not a pinned 24000).
func TestAnOfflineModelIsAskedForAWavAndKeepsItsRate(t *testing.T) {
	m := Model{Package: "audiocpp_fake", ID: "fake", Dir: "fake", GGUF: "m.gguf", Family: "x", Mode: "offline",
		Files: []File{{"m.gguf", "https://x/m.gguf", strings.Repeat("a", 64), 3}}}
	s, _ := serverFixtureFor(t, "", m)
	t.Setenv("AUDIOCPP_FAKE_RATE", "16000")
	clip, err := s.Speak(context.Background(), SpeakRequest{Model: "fake", Input: "hello"})
	if err != nil {
		t.Fatal(err)
	}
	if got := binary.LittleEndian.Uint32(clip.WAV[24:28]); got != 16000 {
		t.Errorf("sample rate %d, want the header's 16000", got)
	}
	if clip.Seconds < 0.49 || clip.Seconds > 0.51 {
		t.Errorf("seconds = %v", clip.Seconds)
	}
}

// A streaming model whose rate is not pinned gets it from a one-word WAV, once.
func TestAStreamingModelWithoutARateReadsItFromAProbe(t *testing.T) {
	m := Model{Package: "audiocpp_fake", ID: "fake", Dir: "fake", GGUF: "m.gguf", Family: "x",
		Files: []File{{"m.gguf", "https://x/m.gguf", strings.Repeat("a", 64), 3}}}
	s, _ := serverFixtureFor(t, "", m)
	t.Setenv("AUDIOCPP_FAKE_RATE", "44100")
	clip, err := s.Speak(context.Background(), SpeakRequest{Model: "fake", Input: "hello"})
	if err != nil {
		t.Fatal(err)
	}
	if got := binary.LittleEndian.Uint32(clip.WAV[24:28]); got != 44100 {
		t.Errorf("sample rate %d, want the probe's 44100", got)
	}
	if s.rates["fake"] != 44100 {
		t.Errorf("rates = %v", s.rates)
	}
}

func TestAModelWithNoVoicesTakesNone(t *testing.T) {
	m := Model{Package: "audiocpp_fake", ID: "fake", Dir: "fake", GGUF: "m.gguf", Family: "x", SampleRate: 24000,
		Files: []File{{"m.gguf", "https://x/m.gguf", strings.Repeat("a", 64), 3}}}
	s, _ := serverFixtureFor(t, "", m)
	if _, err := s.Speak(context.Background(), SpeakRequest{Model: "fake", Input: "hello", Voice: "zed"}); err == nil || !strings.Contains(err.Error(), "no built-in voices") {
		t.Errorf("err = %v", err)
	}
	if _, err := s.Speak(context.Background(), SpeakRequest{Model: "fake", Input: "hello"}); err != nil {
		t.Errorf("a voiceless request failed: %v", err)
	}
	if b := string(speechBody(m, "", "x", nil)); strings.Contains(b, "voice") {
		t.Errorf("body = %s", b)
	}
}

func TestParseWAVReadsRateAndPCM(t *testing.T) {
	pcm, rate, err := parseWAV(pcmWAV([]byte{1, 2, 3, 4}, 12345))
	if err != nil || rate != 12345 || len(pcm) != 4 {
		t.Errorf("%v %d %v", pcm, rate, err)
	}
	for _, bad := range [][]byte{nil, []byte("RIFFxxxxWAVE"), []byte("not a wav at all")} {
		if _, _, err := parseWAV(bad); err == nil {
			t.Errorf("%q parsed", bad)
		}
	}
}

// A reference clip is sent inline as voice_ref in place of the voice, with its transcript; a
// model that only clones needs it, and a bad one is refused before the server is asked.
func TestAReferenceClipReplacesTheVoice(t *testing.T) {
	t.Setenv("AUDIOCPP_FAKE_NEEDREF", "1")
	m := Model{Package: "audiocpp_fake", ID: "fake", Dir: "fake", GGUF: "m.gguf", Family: "x", SampleRate: 24000, Clone: true, ReferenceText: "optional",
		Voices: []string{"alba"}, DefaultVoice: "alba", Files: []File{{"m.gguf", "https://x/m.gguf", strings.Repeat("a", 64), 3}}}
	s, _ := serverFixtureFor(t, "", m)
	ctx := context.Background()
	if _, err := s.Speak(ctx, SpeakRequest{Model: "fake", Input: "hello"}); err == nil || !strings.Contains(err.Error(), "requires a reference WAV") {
		t.Errorf("without a reference: %v", err)
	}
	clip, err := s.Speak(ctx, SpeakRequest{Model: "fake", Input: "hello", Voice: "alba", Reference: []byte("RIFFxxxxWAVEref"), ReferenceText: " what was said "})
	if err != nil || len(clip.WAV) == 0 || clip.Voice != "reference clip" {
		t.Errorf("with a reference: %v, voice %q", err, clip.Voice)
	}
	if _, err := s.Speak(ctx, SpeakRequest{Model: "fake", Input: "hello", Reference: []byte("not a wav at all")}); err == nil || !strings.Contains(err.Error(), "not a WAV") {
		t.Errorf("a reference that is not a WAV: %v", err)
	}
	big := append([]byte("RIFFxxxxWAVE"), make([]byte, MaxReference)...)
	if _, err := s.Speak(ctx, SpeakRequest{Model: "fake", Input: "hello", Reference: big}); err == nil || !strings.Contains(err.Error(), "at most 5 MB") {
		t.Errorf("a reference over 5 MB: %v", err)
	}
	if x := (SpeakRequest{}).extra(m, nil); x != nil {
		t.Errorf("no reference, extra = %v", x)
	}
}

// A model that does not list reference_text refuses a request that has it, so the transcript is
// only sent to a model that takes it.
func TestTheTranscriptGoesOnlyToAModelThatTakesIt(t *testing.T) {
	t.Setenv("AUDIOCPP_FAKE_NOTEXT", "1")
	m := Model{Package: "audiocpp_fake", ID: "fake", Dir: "fake", GGUF: "m.gguf", Family: "x", SampleRate: 24000, Clone: true,
		Files: []File{{"m.gguf", "https://x/m.gguf", strings.Repeat("a", 64), 3}}}
	s, _ := serverFixtureFor(t, "", m)
	if _, err := s.Speak(context.Background(), SpeakRequest{Model: "fake", Input: "hello", Reference: []byte("RIFFxxxxWAVEref"), ReferenceText: "what was said"}); err != nil {
		t.Errorf("a model without the option was sent the transcript: %v", err)
	}
}

func TestASpeechModelsOptionsGoInTheOptionsObject(t *testing.T) {
	t.Setenv("AUDIOCPP_FAKE_WANTOPT", "instruct=a calm narrator")
	m := Model{Package: "audiocpp_fakeopt", ID: "fakeopt", Dir: "fakeopt", GGUF: "m.gguf", Family: "maya1", SampleRate: 24000, Mode: "offline",
		Files: []File{{"m.gguf", "https://x/m.gguf", strings.Repeat("a", 64), 3}},
		Options: []Option{
			{Name: "instruct", Type: "string", Required: true, Description: "voice description"},
			{Name: "temperature", Type: "float", Min: ptr(0), Max: ptr(2)},
		}}
	s, _ := serverFixtureFor(t, "", m)
	if _, err := s.Speak(context.Background(), SpeakRequest{Model: "fakeopt", Input: "hello", Options: map[string]any{"instruct": "a calm narrator", "temperature": 0.7}}); err != nil {
		t.Fatalf("with the option: %v", err)
	}
	// A request without the required option never reaches the server.
	_, err := s.Speak(context.Background(), SpeakRequest{Model: "fakeopt", Input: "hello"})
	var re RequestError
	if !errors.As(err, &re) || !strings.Contains(err.Error(), `needs the option "instruct"`) || !strings.Contains(err.Error(), "voice description") {
		t.Errorf("no options: err = %v", err)
	}
	_, err = s.Speak(context.Background(), SpeakRequest{Model: "fakeopt", Input: "hello", Options: map[string]any{"instruct": "  "}})
	if !errors.As(err, &re) {
		t.Errorf("blank option: err = %v", err)
	}
	// A streaming model without a rate is probed with the same options.
	m.Mode, m.SampleRate = "streaming", 0
	s2, _ := serverFixtureFor(t, "", m)
	if _, err := s2.Speak(context.Background(), SpeakRequest{Model: "fakeopt", Input: "hello", Options: map[string]any{"instruct": "a calm narrator"}}); err != nil {
		t.Fatalf("streaming with the option: %v", err)
	}
}

func TestAnOptionNamedReferenceTextIsTheTranscript(t *testing.T) {
	m := Model{Package: "audiocpp_fakerefopt", ID: "fakerefopt", Dir: "fakerefopt", GGUF: "m.gguf", Family: "f5_tts", SampleRate: 24000, Mode: "offline", Clone: true, ReferenceText: "required",
		Files:   []File{{"m.gguf", "https://x/m.gguf", strings.Repeat("a", 64), 3}},
		Options: []Option{{Name: "reference_text", Type: "string", Required: true}}}
	s, _ := serverFixtureFor(t, "", m)
	// The fake wants the transcript "what was said" at the top of the request; sent as an option it is moved there.
	_, err := s.Speak(context.Background(), SpeakRequest{Model: "fakerefopt", Input: "hello", Reference: []byte("RIFFxxxxWAVEref"), Options: map[string]any{"reference_text": "what was said"}})
	if err != nil {
		t.Fatal(err)
	}
	// The page sends it in the field of its own: that satisfies the required option.
	if _, err := s.Speak(context.Background(), SpeakRequest{Model: "fakerefopt", Input: "hello", Reference: []byte("RIFFxxxxWAVEref"), ReferenceText: "what was said"}); err != nil {
		t.Fatalf("field: %v", err)
	}
	if _, err := s.Speak(context.Background(), SpeakRequest{Model: "fakerefopt", Input: "hello", Reference: []byte("RIFFxxxxWAVEref")}); err == nil || !strings.Contains(err.Error(), `needs the option "reference_text"`) {
		t.Errorf("missing transcript: err = %v", err)
	}
}
