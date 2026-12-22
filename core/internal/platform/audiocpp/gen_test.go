package audiocpp

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"
	"time"
)

func ptr(f float64) *float64 { return &f }

// sfxModel is a sound-effect model with the shape the generator writes for MOSS-SoundEffect v2.
func sfxModel() Model {
	return Model{Package: "audiocpp_fakesfx", ID: "fakesfx", Dir: "fakesfx", GGUF: "m.gguf", Family: "moss_soundeffect", Task: "sfx", Mode: "offline",
		Files: []File{{"m.gguf", "https://x/m.gguf", strings.Repeat("a", 64), 3}},
		Options: []Option{
			{Name: "duration_sec", Type: "float", Min: ptr(0.1), Max: ptr(30)},
			{Name: "num_steps", Type: "int", Min: ptr(1)},
			{Name: "negative_prompt", Type: "string"},
			{Name: "append_duration_suffix", Type: "bool"},
			{Name: "sampler_mode", Type: "enum", Values: []string{"pingpong", "euler"}},
		}}
}

func TestCheckOptionsRefusesWhatTheSpecDoesNot(t *testing.T) {
	m := sfxModel()
	for _, c := range []struct {
		in   map[string]any
		want string
	}{
		{map[string]any{"temperature": 1.0}, `no option "temperature" (it has append_duration_suffix, duration_sec,`},
		{map[string]any{"duration_sec": "ten"}, "is a number"},
		{map[string]any{"duration_sec": 31.0}, "at most 30"},
		{map[string]any{"duration_sec": 0.0}, "at least 0.1"},
		{map[string]any{"num_steps": 2.5}, "whole number"},
		{map[string]any{"append_duration_suffix": "yes"}, "true or false"},
		{map[string]any{"sampler_mode": "dpm"}, "pingpong, euler"},
		{map[string]any{"negative_prompt": 3.0}, "is text"},
	} {
		_, err := m.checkOptions(c.in)
		if err == nil || !strings.Contains(err.Error(), c.want) {
			t.Errorf("%v: err = %v, want %q", c.in, err, c.want)
		}
	}
	got, err := m.checkOptions(map[string]any{"duration_sec": 2.5, "num_steps": 20.0, "negative_prompt": "music", "append_duration_suffix": false, "sampler_mode": "euler"})
	if err != nil {
		t.Fatal(err)
	}
	if b, _ := json.Marshal(got); string(b) != `{"append_duration_suffix":false,"duration_sec":2.5,"negative_prompt":"music","num_steps":20,"sampler_mode":"euler"}` {
		t.Errorf("options = %s", b)
	}
	if _, err := (Model{ID: "pocket"}).checkOptions(map[string]any{"seed": 1.0}); err == nil || !strings.Contains(err.Error(), "takes no request options") {
		t.Errorf("a speech model took options: %v", err)
	}
}

func TestTheServerConfigGivesASoundModelTheGenTask(t *testing.T) {
	speech := Model{Package: "audiocpp_s", ID: "s", Dir: "s", GGUF: "m.gguf", Family: "pocket_tts"}
	s, _ := serverFixtureFor(t, "", sfxModel())
	conf, err := s.platform().config([]Model{sfxModel(), speech}, 1234)
	if err != nil {
		t.Fatal(err)
	}
	var got struct {
		Models []struct{ ID, Task, Mode, Family string }
	}
	if err := json.Unmarshal(conf, &got); err != nil {
		t.Fatal(err)
	}
	if len(got.Models) != 2 || got.Models[0].Task != "gen" || got.Models[0].Mode != "offline" || got.Models[0].Family != "moss_soundeffect" || got.Models[1].Task != "tts" {
		t.Errorf("models = %+v", got.Models)
	}
}

func TestSpeakRunsASoundModelThroughTheTaskRoute(t *testing.T) {
	s, _ := serverFixtureFor(t, "", sfxModel())
	clip, err := s.Speak(context.Background(), SpeakRequest{Model: "fakesfx", Input: "rain on a tin roof", Options: map[string]any{"duration_sec": 2.0}})
	if err != nil {
		t.Fatal(err)
	}
	if clip.Seconds < 1.999 || clip.Seconds > 2.001 {
		t.Errorf("seconds = %v: the option did not arrive", clip.Seconds)
	}
	if string(clip.WAV[:4]) != "RIFF" || clip.Model.ID != "fakesfx" || clip.Voice != "" {
		t.Errorf("clip = %q %+v", clip.WAV[:4], clip.Model.ID)
	}
	// Stereo 44.1 kHz comes back as the server made it: no mono 16-bit conversion.
	clip, err = s.Speak(context.Background(), SpeakRequest{Model: "fakesfx", Input: "stereo wind", Options: map[string]any{"duration_sec": 1.0}})
	if err != nil {
		t.Fatal(err)
	}
	if clip.Seconds < 0.999 || clip.Seconds > 1.001 || clip.WAV[22] != 2 {
		t.Errorf("stereo clip: %v s, %d channels", clip.Seconds, clip.WAV[22])
	}
}

func TestSpeakRefusesWhatASoundModelCannotTake(t *testing.T) {
	s, _ := serverFixtureFor(t, "", sfxModel())
	for _, c := range []struct {
		req  SpeakRequest
		want string
	}{
		{SpeakRequest{Model: "fakesfx", Input: "x", Voice: "alba"}, "takes no voice or reference clip"},
		{SpeakRequest{Model: "fakesfx", Input: "x", Reference: []byte("RIFFxxxxWAVEref")}, "takes no voice or reference clip"},
		{SpeakRequest{Model: "fakesfx", Input: "x", Options: map[string]any{"seed": 1.0}}, `no option "seed"`},
		{SpeakRequest{Model: "fakesfx", Input: "  "}, "the text is empty"},
	} {
		if _, err := s.Speak(context.Background(), c.req); err == nil || !strings.Contains(err.Error(), c.want) {
			t.Errorf("%+v: err = %v, want %q", c.req, err, c.want)
		}
	}
}

// Closing the request does not stop an offline run, so a cancelled sound generation stops
// the server process instead of waiting for it.
func TestCancellingASoundGenerationStopsTheServer(t *testing.T) {
	s, _ := serverFixtureFor(t, "", sfxModel())
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan error, 1)
	go func() {
		_, err := s.Speak(ctx, SpeakRequest{Model: "fakesfx", Input: "slow thunder"})
		done <- err
	}()
	for i := 0; !s.Info().Busy && i < 200; i++ {
		time.Sleep(25 * time.Millisecond)
	}
	for i := 0; !s.Info().Running && i < 200; i++ {
		time.Sleep(25 * time.Millisecond)
	}
	time.Sleep(300 * time.Millisecond) // the request is on its way
	if res := s.Cancel(); !res.Cancelled || !res.ServerStopped {
		t.Errorf("cancel = %+v", res)
	}
	if err := <-done; !errors.Is(err, ErrCancelled) {
		t.Errorf("err = %v", err)
	}
	if s.Info().Running {
		t.Error("the server is still running")
	}
	cancel()
}

func TestGeneratedListOffersTheSoundModels(t *testing.T) {
	want := map[string]string{"audiocpp_moss_soundeffect_q8_0": "sfx", "audiocpp_stable_audio_3_small_sfx_q8_0": "sfx",
		"audiocpp_stable_audio_3_small_music_q8_0": "music", "audiocpp_stable_audio_3_medium_q8_0": "music"}
	for pkg, task := range want {
		m, ok := ModelFor(pkg)
		if !ok {
			t.Errorf("%s is not offered", pkg)
			continue
		}
		var duration bool
		for _, o := range m.Options {
			duration = duration || o.Name == "duration_sec"
		}
		if m.Task != task || m.mode() != "offline" || m.serverTask() != "gen" || len(m.Voices) != 0 || m.Clone || !duration {
			t.Errorf("%s: task %q mode %s voices %v clone %v options %d", pkg, m.Task, m.mode(), m.Voices, m.Clone, len(m.Options))
		}
	}
	m, _ := ModelFor("audiocpp_moss_soundeffect_q8_0")
	if !strings.HasPrefix(m.License, "Apache-2.0") || m.Commercial != "Yes" {
		t.Errorf("MOSS license = %q commercial %q", m.License, m.Commercial)
	}
}

func TestARequiredOptionIsEnforcedUnlessItHasADefault(t *testing.T) {
	m := Model{ID: "maya", Options: []Option{
		{Name: "instruct", Type: "string", Required: true, Description: "voice description"},
		{Name: "lang", Type: "enum", Values: []string{"en", "de"}, Required: true, Default: "en"},
		{Name: "temperature", Type: "float"},
	}}
	for _, in := range []map[string]any{nil, {}, {"temperature": 1.0}, {"instruct": ""}, {"instruct": "   "}, {"instruct": nil}} {
		_, err := m.checkOptions(in)
		var re RequestError
		if !errors.As(err, &re) || !strings.Contains(err.Error(), `needs the option "instruct": voice description`) {
			t.Errorf("%v: err = %v", in, err)
		}
	}
	got, err := m.checkOptions(map[string]any{"instruct": "calm"})
	if err != nil || got["instruct"] != "calm" || len(got) != 1 {
		t.Errorf("got %v, %v", got, err)
	}
	// A model whose options are all optional takes an empty request.
	if got, err := (Model{ID: "x", Options: []Option{{Name: "seed", Type: "int"}}}).checkOptions(nil); err != nil || got != nil {
		t.Errorf("optional only: %v, %v", got, err)
	}
}

// YuE2's package lists no VAE, which its server needs beside the main file; the style is
// required, the lyrics are the request text, and nothing that names a server file is offered.
func TestYuE2InstallsWithItsVAEAndTakesAStyle(t *testing.T) {
	var m Model
	for _, x := range generatedModels(nil) {
		if x.Family == "yue2" {
			if m.ID != "" {
				t.Fatalf("two YuE2 models are offered: %q and %q", m.ID, x.ID)
			}
			m = x
		}
	}
	if m.ID != "yue2-main-q8-0" || m.Task != "music" || m.serverTask() != "gen" {
		t.Fatalf("model = %q, task %q", m.ID, m.Task)
	}
	if m.GGUF != "yue2-3b-q8_0.gguf" || strings.Join(m.GGUFs, ",") != "yue2-3b-q8_0.gguf,yue2-vae-f16.gguf" {
		t.Errorf("GGUFs = %q, %v", m.GGUF, m.GGUFs)
	}
	var files []string
	for _, f := range m.Files {
		files = append(files, f.Rel)
		if f.SHA256 == "" || f.Size == 0 || !strings.Contains(f.URL, "huggingface.co/audio-cpp/Yue2-3B-GGUF/resolve/") {
			t.Errorf("file %+v", f)
		}
	}
	want := "sidecars/yue2-model-config.json,sidecars/yue2-generation-config.json,sidecars/yue2-qwen.tiktoken," +
		"sidecars/yue2-vae-config.json,yue2-3b-q8_0.gguf,yue2-vae-f16.gguf"
	if got := strings.Join(files, ","); got != want {
		t.Errorf("files = %s", got)
	}
	// v0.9.8-mr3-acemusic lists the 4.6B model under CC-BY-NC-SA-4.0; the non-commercial line holds for all of it.
	if !strings.Contains(m.License, "CC-BY-NC-4.0") || !strings.Contains(m.License, "commercial use: No") || !strings.Contains(m.License, "creators") {
		t.Errorf("license = %q", m.License)
	}
	for _, o := range m.Options {
		switch o.Name {
		case "lyrics", "stop_after", "export_semantic", "semantic_prefix", "abc_file", "semantic_prefix_file", "nar_noise_file":
			t.Errorf("option %q is offered", o.Name)
		}
	}
	if _, err := m.checkOptions(nil); err == nil || !strings.Contains(err.Error(), `"style"`) {
		t.Errorf("a request with no style: %v", err)
	}
	if _, err := m.checkOptions(map[string]any{"style": "indie pop", "cot": "off"}); err != nil {
		t.Errorf("a request with a style: %v", err)
	}
	lyrics := "[Verse]\nSoft morning light\n\n[Chorus]\nCarry us home"
	body := string(taskBody(m, lyrics, map[string]any{"style": "indie pop"}, nil, nil))
	if !strings.Contains(body, `"text":"[Verse]\nSoft morning light\n\n[Chorus]\nCarry us home"`) {
		t.Errorf("the lyrics do not reach the server as written: %s", body)
	}
}
