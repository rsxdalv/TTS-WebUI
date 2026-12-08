package audiocpp

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"testing"
)

// fakeTranscribe answers /v1/tasks/run for an asr entry: the text says what arrived (model,
// rate, channels, options), with two words at 0-0.5 s and 2-2.5 s as audio.cpp counts them, in
// samples.
func fakeTranscribe(w http.ResponseWriter, r *http.Request, raw []byte) {
	var req struct {
		Model   string `json:"model"`
		Request struct {
			AudioBase64 string         `json:"audio_base64"`
			Options     map[string]any `json:"options"`
		} `json:"request"`
	}
	_ = json.Unmarshal(raw, &req)
	b, _ := base64.StdEncoding.DecodeString(req.Request.AudioBase64)
	in, err := readPCM16(b)
	if err != nil {
		w.WriteHeader(http.StatusBadRequest)
		fmt.Fprintf(w, `{"error":{"message":%q}}`, err.Error())
		return
	}
	opts, _ := json.Marshal(req.Request.Options)
	w.Header().Set("Content-Type", "application/json")
	fmt.Fprintf(w, `{"text":%q,"language":"en","words":[{"word":"hello","start_sample":0,"end_sample":8000},{"word":"world","start_sample":32000,"end_sample":40000}]}`,
		fmt.Sprintf("%s %d %d %s", req.Model, in.Rate, in.Channels, opts))
}

func asrModel(family string, options ...Option) Model {
	return Model{Package: "audiocpp_fakeasr", ID: "fakeasr", Dir: "fakeasr", GGUF: "m.gguf", Family: family, Task: "asr", Mode: "offline",
		Files: []File{{"m.gguf", "https://x/m.gguf", strings.Repeat("a", 64), 3}}, Options: options}
}

func TestTranscribeSends16kMonoAndTimesInSeconds(t *testing.T) {
	s, _ := serverFixtureFor(t, "", asrModel("qwen3_asr", Option{Name: "language", Type: "string"}))
	out, err := s.Transcribe(context.Background(), TranscribeRequest{Model: "fakeasr", Audio: tone(44100, 2, 3).bytes(), Language: "en"})
	if err != nil {
		t.Fatal(err)
	}
	if want := `fakeasr 16000 1 {"language":"English"}`; out.Text != want {
		t.Errorf("text = %q, want %q", out.Text, want)
	}
	if out.Model != "fakeasr" || out.Seconds < 2.99 || out.Seconds > 3.01 || out.Language != "en" {
		t.Errorf("out = %+v", out)
	}
	if len(out.Words) != 2 || out.Words[1].Start != 2 || out.Words[1].End != 2.5 {
		t.Errorf("words = %+v", out.Words)
	}
	// A pause longer than 0.8 s starts a new line.
	if len(out.Segments) != 2 || out.Segments[0].Text != "hello" {
		t.Errorf("segments = %+v", out.Segments)
	}
}

func TestASpeechModelThatAlsoTranscribesHasASecondEntry(t *testing.T) {
	m := asrModel("lfm2_audio")
	m.Task, m.AlsoASR = "", true
	s, _ := serverFixtureFor(t, "", m)
	for _, id := range []string{"fakeasr", "fakeasr-asr"} {
		out, err := s.Transcribe(context.Background(), TranscribeRequest{Model: id, Audio: tone(16000, 1, 1).bytes()})
		if err != nil {
			t.Fatal(err)
		}
		if !strings.HasPrefix(out.Text, "fakeasr-asr ") || out.Model != "fakeasr" {
			t.Errorf("%s: %+v", id, out)
		}
	}
}

func TestTranscribeRefusals(t *testing.T) {
	s, _ := serverFixtureFor(t, "", asrModel("whistle_asr"))
	for name, r := range map[string]TranscribeRequest{
		"too long":      {Model: "fakeasr", Audio: tone(16000, 1, 31).bytes()},
		"no audio":      {Model: "fakeasr"},
		"not a WAV":     {Model: "fakeasr", Audio: []byte("mp3")},
		"unknown model": {Model: "nothing", Audio: tone(16000, 1, 1).bytes()},
		"no option":     {Model: "fakeasr", Audio: tone(16000, 1, 1).bytes(), Options: map[string]any{"seed": 1.0}},
	} {
		if _, err := s.Transcribe(context.Background(), r); !errors.As(err, new(RequestError)) {
			t.Errorf("%s: %v", name, err)
		}
	}
	if s.Info().Running {
		t.Error("a refused request started the server")
	}
	if _, err := s.Speak(context.Background(), SpeakRequest{Model: "fakeasr", Input: "hi"}); !errors.As(err, new(RequestError)) {
		t.Errorf("speak with an asr model: %v", err)
	}
}

func TestTranscribeDefaultsAndLanguages(t *testing.T) {
	sense := asrModel("sense_asr", Option{Name: "audio_chunk_mode", Type: "enum"}, Option{Name: "language", Type: "string"})
	if got := sense.transcribeDefaults(nil, "", 5); got["audio_chunk_mode"] != "fixed" || got["language"] != nil {
		t.Errorf("sense: %v", got)
	}
	if got := asrModel("samsone", Option{Name: "instruct", Type: "string"}).transcribeDefaults(nil, "en", 5); got["instruct"] == nil || got["language"] != nil {
		t.Errorf("samsone: %v", got)
	}
	for _, c := range [][3]string{{"owsm", "de", "deu"}, {"nemotron_asr", "en", "en-US"}, {"canary_asr", "auto", ""}, {"kroko_asr", "FR", "fr"}, {"owsm", "eng", "eng"}} {
		if got := languageFor(c[0], c[1]); got != c[2] {
			t.Errorf("languageFor(%s, %s) = %q, want %q", c[0], c[1], got, c[2])
		}
	}
}

func TestParseTranscriptSpeakersAndFamilies(t *testing.T) {
	out, err := asrModel("moss_transcribe_diarize").parseTranscript([]byte(`{"text":"[0.0][S01]hi[1.0]","speaker_turns":[{"start_sample":0,"end_sample":16000,"speaker_id":"S01","text":"hi"}]}`))
	if err != nil || out.Text != "S01: hi" || len(out.Segments) != 1 || out.Segments[0].Speaker != "S01" || out.Segments[0].End != 1 {
		t.Errorf("moss: %+v %v", out, err)
	}
	out, err = asrModel("ming3_audio").parseTranscript([]byte(`{"text":"English\thello there"}`))
	if err != nil || out.Text != "hello there" || out.Language != "English" {
		t.Errorf("ming: %+v %v", out, err)
	}
	if _, err := asrModel("citrinet_asr").parseTranscript([]byte(`{"timing":{}}`)); err == nil {
		t.Error("an answer with no text was taken")
	}
}

func TestSpeechToTextFixups(t *testing.T) {
	for _, m := range Models {
		switch m.Family {
		case "vibeasr":
			if !strings.HasPrefix(m.GGUF, "vibeasr-lm") || m.GGUFs[0] != m.GGUF {
				t.Errorf("vibeasr is given %s", m.GGUF)
			}
		case "kroko_asr":
			if len(m.Languages) != 1 {
				t.Errorf("kroko lists %v", m.Languages)
			}
		case "phonon2_asr":
			if m.sessionOptions("cpu")["phonon2_asr.offline_mode"] != "auto" {
				t.Error("phonon2 decodes long files whole")
			}
		}
		for _, o := range m.Options {
			if m.Transcribes() && o.Name == "audio_chunk_mode" && contains(o.Values, "vad") {
				t.Errorf("%s offers vad chunking", m.ID)
			}
		}
	}
	long := asrModel("ming3_audio", Option{Name: "max_tokens", Type: "int"})
	if got := long.transcribeDefaults(nil, "", 600); got["max_tokens"] != 4800 {
		t.Errorf("ming: %v", got)
	}
}

func TestEveryASRFamilyIsInstallable(t *testing.T) {
	families := map[string]bool{}
	ids := map[string]bool{}
	for _, m := range Models {
		if ids[m.ID] || ids[m.asrID()] {
			t.Errorf("two models answer to %s", m.ID)
		}
		ids[m.ID], ids[m.asrID()] = true, true
		if m.Transcribes() {
			families[m.Family] = true
			if m.Task == "asr" && (m.serverTask() != "asr" || m.mode() != "offline") {
				t.Errorf("%s: %s %s", m.ID, m.serverTask(), m.mode())
			}
		}
	}
	if len(families) != 38 {
		t.Errorf("%d families transcribe, want 38", len(families))
	}
}
