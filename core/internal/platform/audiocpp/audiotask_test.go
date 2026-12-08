package audiocpp

import (
	"context"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func vcModel() Model {
	return Model{Package: "audiocpp_fakevc", ID: "fakevc", Dir: "fakevc", GGUF: "m.gguf", Family: "seed_vc", Task: "vc", Mode: "offline",
		ReferenceText: "optional",
		Files:         []File{{"m.gguf", "https://x/m.gguf", strings.Repeat("a", 64), 3}},
		Options: []Option{
			{Name: "duration_scale", Type: "float", Min: ptr(0.1), Max: ptr(4)},
			{Name: "seed", Type: "int", Min: ptr(0)},
			{Name: "noise_file", Type: "path"},
		}}
}

func sepModel(family string) Model {
	return Model{Package: "audiocpp_fakesep", ID: "fakesep", Dir: "fakesep", GGUF: "m.gguf", Family: family, Task: "sep",
		Files:   []File{{"m.gguf", "https://x/m.gguf", strings.Repeat("a", 64), 3}},
		Options: []Option{{Name: "seed", Type: "int", Min: ptr(0)}}}
}

var refWAV = []byte("RIFFxxxxWAVEref")

func processOK(t *testing.T, s *Server, r ProcessRequest) ProcessOutput {
	t.Helper()
	out, err := s.Process(context.Background(), r)
	if err != nil {
		t.Fatalf("Process: %v", err)
	}
	return out
}

func rateOf(t *testing.T, wav []byte) int {
	t.Helper()
	w, err := readPCM16(wav)
	if err != nil {
		t.Fatal(err)
	}
	return w.Rate
}

func TestVoiceConversionSendsAudioAndReferenceAndReturnsOneFile(t *testing.T) {
	s, _ := serverFixtureFor(t, "", vcModel())
	in := tone(16000, 1, 1).bytes()
	out := processOK(t, s, ProcessRequest{Model: "fakevc", Audio: in, Reference: refWAV, ReferenceText: "what was said",
		Options: map[string]any{"duration_scale": 0.5}})
	if len(out.Files) != 1 || out.Files[0].Name != "converted" {
		t.Fatalf("files = %+v", out.Files)
	}
	if got := out.Files[0].Seconds; got < 0.499 || got > 0.501 {
		t.Errorf("seconds = %v: the option did not arrive", got)
	}
	if rateOf(t, out.Files[0].WAV) != 22050 || out.Model.ID != "fakevc" || out.Options["duration_scale"] != 0.5 {
		t.Errorf("out = %+v", out.Options)
	}
	// vc does not resample: the input goes in as it is.
}

func TestSeparationGivesEveryStemAUniqueSafeName(t *testing.T) {
	s, _ := serverFixtureFor(t, "", sepModel("mossformer2"))
	out := processOK(t, s, ProcessRequest{Model: "fakesep", Audio: tone(48000, 2, 1).bytes()})
	var names []string
	for _, f := range out.Files {
		names = append(names, f.Name)
		if f.Seconds < 0.99 || f.Seconds > 1.01 {
			t.Errorf("%s: %v s", f.Name, f.Seconds)
		}
	}
	if got, want := strings.Join(names, ","), "vocals,drums,other_stem,vocals_2"; got != want {
		t.Errorf("names = %s, want %s", got, want)
	}
	// MossFormer2 lists no input rate: the 48 kHz mix arrived as it was (the fake's first
	// stem has the rate the input arrived with).
	if got := rateOf(t, out.Files[0].WAV); got != 48000 {
		t.Errorf("a model with no input rate got %d Hz", got)
	}
}

func TestSeparationConvertsTheInputToTheRateTheModelWants(t *testing.T) {
	for _, family := range []string{"htdemucs", "htdemucs_6stems", "bs_roformer", "mel_band_roformer"} {
		s, _ := serverFixtureFor(t, "", sepModel(family))
		out := processOK(t, s, ProcessRequest{Model: "fakesep", Audio: tone(48000, 2, 0.5).bytes()})
		if got := rateOf(t, out.Files[0].WAV); got != 44100 {
			t.Errorf("%s: the server got %d Hz, want 44100", family, got)
		}
		if got := out.Files[0].Seconds; got < 0.49 || got > 0.51 {
			t.Errorf("%s: %v s after resampling", family, got)
		}
	}
	// A file already at the rate is passed through byte for byte.
	m := sepModel("htdemucs")
	in := tone(44100, 2, 0.1).bytes()
	if got, err := m.prepareInput(in); err != nil || string(got) != string(in) {
		t.Errorf("same rate: err %v, changed %v", err, string(got) != string(in))
	}
}

func TestProcessRefusesWhatItCanTellBeforeTheServerStarts(t *testing.T) {
	vc, sep := vcModel(), sepModel("htdemucs")
	vcOnly := Model{Package: "p", ID: "tts1", Family: "pocket_tts", Voices: []string{"a"}, DefaultVoice: "a"}
	s := &Server{root: mustRoot(t), Models: []Model{vc, sep, vcOnly}}
	good := tone(16000, 1, 0.2).bytes()
	big := make([]byte, MaxProcessAudio+1)
	for _, c := range []struct {
		name string
		req  ProcessRequest
		want string
	}{
		{"no audio", ProcessRequest{Model: "fakevc", Reference: refWAV}, "no audio"},
		{"not a wav", ProcessRequest{Model: "fakevc", Audio: []byte("hello there, not a wav"), Reference: refWAV}, "not a WAV"},
		{"too long", ProcessRequest{Model: "fakevc", Audio: big, Reference: refWAV}, "at most 48 MB"},
		{"8-bit", ProcessRequest{Model: "fakevc", Audio: wav8bit(), Reference: refWAV}, "16-bit"},
		{"vc without a reference", ProcessRequest{Model: "fakevc", Audio: good}, "send one"},
		{"reference not a wav", ProcessRequest{Model: "fakevc", Audio: good, Reference: []byte("not a wav at all")}, "not a WAV"},
		{"reference too big", ProcessRequest{Model: "fakevc", Audio: good, Reference: append(append([]byte{}, refWAV...), make([]byte, MaxReference)...)}, "at most 5 MB"},
		{"sep with a reference", ProcessRequest{Model: "fakesep", Audio: good, Reference: refWAV}, "takes no reference"},
		{"unknown option", ProcessRequest{Model: "fakevc", Audio: good, Reference: refWAV, Options: map[string]any{"volume": 1.0}}, `no option "volume"`},
		{"out of range", ProcessRequest{Model: "fakevc", Audio: good, Reference: refWAV, Options: map[string]any{"duration_scale": 9.0}}, "at most 4"},
		{"a server path", ProcessRequest{Model: "fakevc", Audio: good, Reference: refWAV, Options: map[string]any{"noise_file": "C:/secret.bin"}}, "path on the computer"},
		{"a text model", ProcessRequest{Model: "tts1", Audio: good}, "takes text"},
		{"unknown model", ProcessRequest{Model: "nope", Audio: good}, "not an audio.cpp model"},
	} {
		_, err := s.Process(context.Background(), c.req)
		var re RequestError
		if err == nil || !strings.Contains(err.Error(), c.want) {
			t.Errorf("%s: err = %v, want %q", c.name, err, c.want)
		} else if c.name != "unknown model" && !errors.As(err, &re) {
			t.Errorf("%s: %T is not a RequestError (the route would answer 502, not 400)", c.name, err)
		}
	}
	if s.Info().Running {
		t.Error("something started")
	}
	// And the other way: a vc or sep model refuses a text request.
	if _, err := s.Speak(context.Background(), SpeakRequest{Model: "fakesep", Input: "hello"}); err == nil || !errors.As(err, new(RequestError)) || !strings.Contains(err.Error(), "POST process") {
		t.Errorf("Speak on a sep model: %v", err)
	}
}

func wav8bit() []byte {
	b := pcm16{Rate: 8000, Channels: 1, Samples: make([]int16, 100)}.bytes()
	binary.LittleEndian.PutUint16(b[34:], 8)
	return b
}

func TestAServerErrorIsSaidWithItsMessage(t *testing.T) {
	// The fake refuses a vc request that has no voice_ref; a test reaches that by turning the
	// platform's own check off (the model says it needs none).
	m := vcModel()
	m.Family = "rvc" // takes no reference: the platform sends none, the fake wants one
	s, _ := serverFixtureFor(t, "", m)
	_, err := s.Process(context.Background(), ProcessRequest{Model: "fakevc", Audio: tone(16000, 1, 0.2).bytes()})
	if err == nil || !strings.Contains(err.Error(), "HTTP 400") || !strings.Contains(err.Error(), "vc needs a voice_ref") {
		t.Errorf("err = %v", err)
	}
	if errors.As(err, new(RequestError)) {
		t.Error("a server error is not a RequestError")
	}
}

func TestCancellingAnAudioTaskStopsTheServerAndTheNextRunWorks(t *testing.T) {
	s, _ := serverFixtureFor(t, "", sepModel("htdemucs"))
	res := make(chan error, 1)
	go func() {
		_, err := s.Process(context.Background(), ProcessRequest{Model: "fakesep", Audio: tone(44100, 2, 0.2).bytes(), Options: map[string]any{"seed": 999.0}})
		res <- err
	}()
	waitFor(t, func() bool { return s.Info().Busy && s.Info().Running })
	time.Sleep(200 * time.Millisecond)
	// A second run at once is refused, like a second generation.
	if _, err := s.Process(context.Background(), ProcessRequest{Model: "fakesep", Audio: tone(44100, 2, 0.2).bytes()}); !errors.Is(err, ErrBusy) {
		t.Errorf("second run: %v", err)
	}
	cr := s.Cancel()
	if !cr.Cancelled {
		t.Fatalf("cancel = %+v", cr)
	}
	if err := <-res; !errors.Is(err, ErrCancelled) {
		t.Fatalf("Process = %v", err)
	}
	if s.Info().Running {
		t.Error("the server was left running: an offline run is only cancelled by stopping it")
	}
	if out := processOK(t, s, ProcessRequest{Model: "fakesep", Audio: tone(44100, 2, 0.2).bytes()}); len(out.Files) != 4 {
		t.Errorf("after a cancel: %d files", len(out.Files))
	}
}

func TestTheServerConfigGivesAnAudioModelItsTaskOfflineAndRoomForASong(t *testing.T) {
	s, _ := serverFixtureFor(t, "", vcModel())
	conf, err := s.platform().config([]Model{vcModel(), sepModel("htdemucs"), {Package: "audiocpp_s", ID: "s", Dir: "s", GGUF: "m.gguf", Family: "pocket_tts"}}, 1234)
	if err != nil {
		t.Fatal(err)
	}
	var got struct {
		Limit  int64 `json:"max_request_body_bytes"`
		Models []struct{ ID, Task, Mode string }
	}
	if err := json.Unmarshal(conf, &got); err != nil {
		t.Fatal(err)
	}
	if got.Models[0].Task != "vc" || got.Models[1].Task != "sep" || got.Models[2].Task != "tts" ||
		got.Models[0].Mode != "offline" || got.Models[1].Mode != "offline" {
		t.Errorf("models = %+v", got.Models)
	}
	// MaxProcessAudio of WAV as base64, and a reference clip, with the JSON around them.
	if need := int64(MaxProcessAudio+MaxReference) * 4 / 3; got.Limit < need {
		t.Errorf("max_request_body_bytes = %d, a full request is %d", got.Limit, need)
	}
	if !vcModel().needsReference() || sepModel("x").needsReference() || (Model{Family: "rvc", Task: "vc"}).needsReference() || (Model{}).audioTask() {
		t.Error("needsReference / audioTask")
	}
	if (Model{Family: "htdemucs", Task: "sep"}).inputRate() != 44100 || (Model{Family: "seed_vc", Task: "vc"}).inputRate() != 0 {
		t.Error("inputRate")
	}
}

func TestParseTaskAudioReadsEveryShapeOfAResult(t *testing.T) {
	wav := base64.StdEncoding.EncodeToString(tone(8000, 1, 0.1).bytes())
	raw := tone(8000, 1, 0.1).bytes()
	for _, c := range []struct {
		name, body string
		want       []string
	}{
		{"one audio", `{"audio":"` + wav + `","sample_rate":8000}`, []string{""}},
		{"named", `{"named_audio_outputs":[{"id":"a","audio":"` + wav + `"},{"id":"b","audio":"data:audio/wav;base64,` + wav + `"}]}`, []string{"a", "b"}},
		{"named wins over audio", `{"audio":"` + wav + `","named_audio_outputs":[{"id":"only","audio":"` + wav + `"}]}`, []string{"only"}},
		{"under result", `{"result":{"audio":"` + wav + `"}}`, []string{""}},
		{"a wav itself", string(raw), []string{""}},
	} {
		got, err := parseTaskAudio([]byte(c.body))
		if err != nil || len(got) != len(c.want) {
			t.Errorf("%s: %v %d", c.name, err, len(got))
			continue
		}
		for i, g := range got {
			if g.ID != c.want[i] || string(g.WAV) != string(raw) {
				t.Errorf("%s[%d]: id %q", c.name, i, g.ID)
			}
		}
	}
	for name, body := range map[string]string{"no audio": `{"text":"x"}`, "not json": `<html>`, "error": `{"error":{"message":"boom"}}`, "bad base64": `{"audio":"***"}`} {
		if _, err := parseTaskAudio([]byte(body)); err == nil {
			t.Errorf("%s: no error", name)
		}
	}
	if m := serverMessage([]byte(`{"error":{"message":"boom"}}`)); m != "boom" {
		t.Errorf("message = %q", m)
	}
	if m := serverMessage([]byte(`{"error":"plain"}`)); m != "plain" {
		t.Errorf("message = %q", m)
	}
}

func processPost(t *testing.T, h *Handler, body map[string]any) *httptest.ResponseRecorder {
	t.Helper()
	b, _ := json.Marshal(body)
	r := httptest.NewRequest(http.MethodPost, Prefix+"process", strings.NewReader(string(b)))
	r.RemoteAddr = "127.0.0.1:5000"
	r.Header.Set("Content-Type", "application/json")
	r.Header.Set(TokenHeader, "tok")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

func b64(b []byte) string { return base64.StdEncoding.EncodeToString(b) }

func TestTheProcessRouteSavesAllTheFilesOfARunInOneFolder(t *testing.T) {
	s, _ := serverFixtureFor(t, "", sepModel("htdemucs"))
	h := NewHandler(s.root, "tok", nil)
	h.Now = func() time.Time { return time.Date(2026, 12, 7, 10, 0, 0, 0, time.UTC) }
	w := processPost(t, h, map[string]any{"model": "fakesep", "audio": "data:audio/wav;base64," + b64(tone(48000, 2, 1).bytes())})
	var res ProcessResult
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &res) != nil {
		t.Fatalf("HTTP %d %s", w.Code, w.Body.String())
	}
	if res.Task != "sep" || res.Model != "fakesep" || len(res.Files) != 4 || res.Seconds < 0.99 || res.Seconds > 1.01 || !strings.HasPrefix(res.Folder, "outputs/") {
		t.Fatalf("result = %+v", res)
	}
	for _, f := range res.Files {
		if !strings.HasPrefix(f.WAV, res.Folder+"/") {
			t.Errorf("%s is not in %s", f.WAV, res.Folder)
		}
		b, err := os.ReadFile(filepath.Join(s.root.Dir(), filepath.FromSlash(f.WAV)))
		if err != nil || rateOf(t, b) != 44100 {
			t.Errorf("%s: %v", f.WAV, err)
		}
	}
	// The main file (the vocals) has the History's usual company: a PNG and the JSON.
	entries, _ := os.ReadDir(filepath.Join(s.root.Dir(), filepath.FromSlash(res.Folder)))
	var ext = map[string]int{}
	for _, e := range entries {
		ext[filepath.Ext(e.Name())]++
	}
	if ext[".wav"] != 4 || ext[".png"] != 1 || ext[".json"] != 1 {
		t.Errorf("folder = %v", ext)
	}
	meta, _ := os.ReadFile(filepath.Join(s.root.Dir(), filepath.FromSlash(strings.TrimSuffix(res.Files[0].WAV, ".wav")+".json")))
	for _, want := range []string{`"model": "fakesep"`, `"task": "sep"`, `"vocals"`, `"drums"`} {
		if !strings.Contains(string(meta), want) {
			t.Errorf("metadata lacks %s: %s", want, meta)
		}
	}
	// A second run does not overwrite the first.
	var again ProcessResult
	w = processPost(t, h, map[string]any{"model": "fakesep", "audio": b64(tone(44100, 2, 0.2).bytes())})
	if json.Unmarshal(w.Body.Bytes(), &again) != nil || again.Folder == res.Folder {
		t.Errorf("second run in %q (first %q): %s", again.Folder, res.Folder, w.Body.String())
	}
}

func TestTheProcessRouteConvertsAVoiceAndSaysPlainlyWhatIsWrong(t *testing.T) {
	s, _ := serverFixtureFor(t, "", vcModel())
	h := NewHandler(s.root, "tok", nil)
	audio := b64(tone(16000, 1, 1).bytes())
	ref := b64(refWAV)
	w := processPost(t, h, map[string]any{"model": "fakevc", "audio": audio, "reference": "data:audio/wav;base64," + ref, "reference_text": "what was said"})
	var res ProcessResult
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &res) != nil || res.Task != "vc" || len(res.Files) != 1 || res.Files[0].Name != "converted" {
		t.Fatalf("HTTP %d %s", w.Code, w.Body.String())
	}
	for name, c := range map[string]struct {
		body map[string]any
		code int
		want string
	}{
		"audio not base64":     {map[string]any{"model": "fakevc", "audio": "*not* base64", "reference": ref}, 400, "audio is not base64"},
		"reference not base64": {map[string]any{"model": "fakevc", "audio": audio, "reference": "*not*"}, 400, "reference is not base64"},
		"no reference":         {map[string]any{"model": "fakevc", "audio": audio}, 400, "send one"},
		"unknown field":        {map[string]any{"model": "fakevc", "audio": audio, "reference": ref, "voice": "x"}, 400, "bad JSON"},
		"a path option":        {map[string]any{"model": "fakevc", "audio": audio, "reference": ref, "options": map[string]any{"noise_file": "x"}}, 400, "path on the computer"},
		"not a vc model":       {map[string]any{"model": "nope", "audio": audio, "reference": ref}, 502, "not an audio.cpp model"},
	} {
		if w := processPost(t, h, c.body); w.Code != c.code || !strings.Contains(w.Body.String(), c.want) {
			t.Errorf("%s: HTTP %d %s, want %d %q", name, w.Code, w.Body.String(), c.code, c.want)
		}
	}
	// GET is the wrong method; the wrong token is 403 like every route.
	r := httptest.NewRequest(http.MethodGet, Prefix+"process", nil)
	r.RemoteAddr = "127.0.0.1:5000"
	r.Header.Set(TokenHeader, "tok")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, r)
	if rec.Code != http.StatusMethodNotAllowed {
		t.Errorf("GET process: %d", rec.Code)
	}
}

// BS-RoFormer's Q8 weights gave noise on a Vulkan GPU with no fp16 (see Model.sessionOptions):
// its server entry asks for f32 weights on Vulkan only; no other family gets a session option.
func TestBSRoformerGetsFloatWeightsOnVulkanOnly(t *testing.T) {
	m := Model{ID: "bs", Family: "bs_roformer", Task: "sep"}
	if got := m.sessionOptions("vulkan"); got["weight_type"] != "f32" {
		t.Errorf("vulkan: %v", got)
	}
	if got := m.sessionOptions("cpu"); got != nil {
		t.Errorf("cpu: %v", got)
	}
	if got := (Model{Family: "mel_band_roformer", Task: "sep"}).sessionOptions("vulkan"); got != nil {
		t.Errorf("mel_band_roformer: %v", got)
	}
	s, _ := serverFixtureFor(t, "", m)
	p := s.platform()
	st, _ := json.Marshal(State{Name: Name, Version: Version, Row: RowVulkan})
	if err := os.WriteFile(p.stateFile(), st, 0o644); err != nil {
		t.Fatal(err)
	}
	conf, err := p.config([]Model{m}, 1)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(conf), `"weight_type": "f32"`) {
		t.Errorf("server.json has no session option: %s", conf)
	}
}

// Tone Color VC's server refuses any rate but 22.05 kHz when the build has no libsoxr (real run
// on the pinned Windows build): the clip to convert and the reference are both resampled to it.
func TestToneColorVCGetsItsAudioAndItsReferenceAt22050(t *testing.T) {
	m := Model{ID: "tc", Family: "tone_color_vc", Task: "vc"}
	in, err := m.prepareInput(tone(16000, 1, 0.5).bytes())
	if err != nil || rateOf(t, in) != 22050 {
		t.Fatalf("input: %v %d", err, len(in))
	}
	ref, err := m.prepareReference(tone(44100, 2, 0.5).bytes())
	if err != nil || rateOf(t, ref) != 22050 {
		t.Fatalf("reference: %v", err)
	}
	if got, err := (Model{Family: "seed_vc", Task: "vc"}).prepareReference(refWAV); err != nil || string(got) != string(refWAV) {
		t.Errorf("another family's reference changed: %v", err)
	}
}
