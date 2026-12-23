package openaiapi

import (
	"context"
	"encoding/json"
	"os"
	"strings"
	"testing"
)

const testPresets = `{"_version":"1.0.0","global_preset":{
  "vv": {"model":"m","label":"Two voices","params":{"voice":"a,b","cfg_scale":1.5,"inference_steps":20}},
  "plain": {"model":"m","params":{"exaggeration":0.5}},
  "heart": {"model":"hexgrad/Kokoro-82M","params":{"voice":"af_heart"}},
  "cached": {"model":"m","params":{},"rvc_params":{}},
  "rvc": {"model":"m","params":{},"rvc_params":{"pitch_up_key":"0"}},
  "nomodel": {"params":{}},
  "loop": {"model":"global_preset"}
}}`

// presetFixture is a listener with a presets file (doc; "" writes none) and no engine
// registered yet.
func presetFixture(t *testing.T, doc string, eng Engines) (base, file string) {
	t.Helper()
	file = PresetsFile(t.TempDir())
	if doc != "" {
		writePresets(t, file, doc)
	}
	c := &cfg{doc: section("127.0.0.1", freePort(t), "")}
	s := New(Options{Config: c, Engines: eng, PresetsFile: file, Lookup: func(string) string { return "" }})
	st, err := s.Start()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { s.Stop() })
	return "http://" + st.Bound, file
}

func writePresets(t *testing.T, file, doc string) {
	t.Helper()
	if err := os.MkdirAll(file[:strings.LastIndexAny(file, `/\`)], 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(file, []byte(doc), 0o644); err != nil {
		t.Fatal(err)
	}
}

// request is the last request the engine got.
func request(t *testing.T, e *wavEngine) map[string]any {
	t.Helper()
	e.mu.Lock()
	defer e.mu.Unlock()
	var m map[string]any
	if err := json.Unmarshal([]byte(e.bodies[len(e.bodies)-1]), &m); err != nil {
		t.Fatal(err)
	}
	return m
}

func TestAPresetBecomesARequestForItsModel(t *testing.T) {
	eng := newWAVEngine(t)
	base, _ := presetFixture(t, testPresets, nil)
	register(t, base, "m", eng.srv.URL, "")

	// The client's own params are a client's defaults (SillyTavern sends them with
	// every request): the preset's win by replacing them.
	code, _, body := speak(t, base, `{"model":"global_preset","voice":"vv","input":"hi","speed":1.5,"params":{"cfg_scale":9,"model_name":"x"}}`)
	if code != 200 {
		t.Fatalf("%d %s", code, body)
	}
	got, _ := json.Marshal(request(t, eng))
	want := `{"input":"hi","model":"m","params":{"cfg_scale":1.5,"inference_steps":20},"speed":1.5,"voice":"a,b"}`
	if string(got) != want {
		t.Errorf("the engine got %s, want %s", got, want)
	}

	// A preset without a voice of its own sends none, never the preset's name.
	if code, _, body = speak(t, base, `{"model":"global_preset","voice":"plain","input":"hi"}`); code != 200 {
		t.Fatalf("%d %s", code, body)
	}
	if v, ok := request(t, eng)["voice"]; ok {
		t.Errorf("the engine got the voice %v", v)
	}

	// An empty rvc_params asks for nothing.
	if code, _, body = speak(t, base, `{"model":"global_preset","voice":"cached","input":"hi","params":{"rvc_params":{}}}`); code != 200 {
		t.Errorf("%d %s", code, body)
	}
}

func TestAPresetWorksWithFormatsAndPauses(t *testing.T) {
	eng := newWAVEngine(t)
	base, _ := presetFixture(t, testPresets, nil)
	register(t, base, "m", eng.srv.URL, "")

	code, hdr, body := speak(t, base, `{"model":"global_preset","voice":"vv","input":"hi","response_format":"flac"}`)
	if code != 200 || hdr.Get("Content-Type") != "audio/flac" || !strings.HasPrefix(string(body), "fLaC") {
		t.Errorf("flac: %d %q", code, hdr.Get("Content-Type"))
	}
	if code, _, body = speak(t, base, `{"model":"global_preset","voice":"vv","input":"One. [pause:100] Two."}`); code != 200 {
		t.Fatalf("pauses: %d %s", code, body)
	}
	if got := strings.Join(eng.inputs(t)[1:], "|"); got != "One.|Two." {
		t.Errorf("the engine was asked for %q", got)
	}
	if last := request(t, eng); last["model"] != "m" || last["voice"] != "a,b" {
		t.Errorf("a stretch lost the preset: %v", last)
	}
}

func TestAPresetStartsTheEngineOfItsModel(t *testing.T) {
	eng := newWAVEngine(t)
	fake := &fakeEngines{pkgs: map[string]string{"kokoro": "tts_webui_extension.kokoro"}}
	base, _ := presetFixture(t, testPresets, fake)
	fake.ensure = func(_ context.Context, _, host string) error {
		register(t, host, "kokoro", eng.srv.URL, "")
		return nil
	}

	// "hexgrad/Kokoro-82M" is the engine's model "kokoro".
	code, _, body := speak(t, base, `{"model":"global_preset","voice":"heart","input":"hi"}`)
	if code != 200 || fake.calls.Load() != 1 {
		t.Fatalf("%d %s, started %d times", code, body, fake.calls.Load())
	}
	if last := request(t, eng); last["model"] != "kokoro" || last["voice"] != "af_heart" {
		t.Errorf("the engine got %v", last)
	}
}

func TestPresetsAreListedAsAModelAndItsVoices(t *testing.T) {
	base, file := presetFixture(t, "", nil)
	if _, body := get(t, base+"/v1/models", nil); strings.Contains(body, PresetModel) {
		t.Errorf("listed without presets: %s", body)
	}
	if code, body := get(t, base+"/v1/audio/voices/global_preset", nil); code != 200 || strings.TrimSpace(body) != `{"voices":[]}` {
		t.Errorf("voices without presets: %d %s", code, body)
	}

	// Saved later: no restart.
	writePresets(t, file, testPresets)
	for _, path := range []string{"/v1/models", "/v1/audio/models", "/v1/models/global_preset"} {
		if code, body := get(t, base+path, nil); code != 200 || !strings.Contains(body, `"global_preset"`) {
			t.Errorf("%s: %d %s", path, code, body)
		}
	}
	code, body := get(t, base+"/v1/audio/voices/global_preset", nil)
	if code != 200 || !strings.Contains(body, `{"label":"Two voices","value":"vv"}`) || !strings.Contains(body, `{"label":"plain","value":"plain"}`) {
		t.Errorf("voices: %d %s", code, body)
	}
}

func TestPresetRequestsThatAreRefused(t *testing.T) {
	eng := newWAVEngine(t)
	base, file := presetFixture(t, testPresets, nil)
	register(t, base, "m", eng.srv.URL, "")

	refused := func(body string, status int, text string) {
		t.Helper()
		code, _, got := speak(t, base, body)
		if code != status || !strings.Contains(string(got), text) {
			t.Errorf("%s: %d %s, want %d with %q", body, code, got, status, text)
		}
	}
	refused(`{"model":"global_preset","voice":"nope","input":"hi"}`, 400, `available presets: cached, heart, loop, nomodel, plain, rvc, vv`)
	refused(`{"model":"global_preset","voice":"nomodel","input":"hi"}`, 400, `cannot be used`)
	refused(`{"model":"global_preset","voice":"loop","input":"hi"}`, 400, `cannot be used`)
	refused(`{"model":"global_preset","voice":"rvc","input":"hi"}`, 501, `rvc_params`)
	refused(`{"model":"m","input":"hi","params":{"rvc_params":{"model_path":"x"}}}`, 501, `rvc_params`)
	if n := len(eng.bodies); n != 0 {
		t.Errorf("the engine got %d refused requests", n)
	}

	writePresets(t, file, `not json`)
	refused(`{"model":"global_preset","voice":"vv","input":"hi"}`, 500, `the presets file cannot be read`)
	writePresets(t, file, `{"_version":"1.0.0","global_preset":{}}`)
	refused(`{"model":"global_preset","voice":"vv","input":"hi"}`, 400, `no presets are saved`)
}
