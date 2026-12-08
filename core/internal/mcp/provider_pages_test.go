package mcp

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
)

const musicPage = `{"schema":1,"id":"musicgen-tts",
 "state":{"seed":0,"use_random_seed":true,"text":"lofi","melody":{"__type":"local_cache_file","path":"https://example.com/a.mp3"},
          "model_name":"facebook/musicgen-small","duration":10,"cfg_coef":3.0,"multi_band":false,"device":"auto","computed":"a","level":1,"tab":"one"},
 "root":{"type":"div","children":["a heading",
   {"type":"Tabs","props":{"bind":"tab"},"children":[
     {"type":"TextArea","props":{"bind":"text","label":"Prompt"}},
     {"type":"Select","props":{"bind":"model_name","label":"Model","options":[{"value":"facebook/musicgen-small","label":"Small"},{"value":"facebook/audiogen-medium","label":"AudioGen"}]}},
     {"type":"FileInput","props":{"bind":"melody"}},
     {"type":"Slider","props":{"bind":"duration","label":"Seconds","min":1,"max":30,"step":1}},
     {"type":"Slider","props":{"bind":"cfg_coef","min":0,"max":10,"step":0.1}},
     {"type":"Toggle","props":{"bind":"multi_band"}},
     {"type":"Radio","props":{"bind":"device","options":["auto","cpu"]}},
     {"type":"Select","props":{"bind":"computed","options":"data.models"}},
     {"type":"Radio","props":{"bind":"level","options":[1,2]}},
     {"type":"SeedInput","props":{"bind":"seed","randomBind":"use_random_seed"}},
     {"type":"Slider","props":{"bind":"not_in_state","min":0,"max":1}}
   ]}]}}`

const speechPage = `{"schema":1,"id":"kok","state":{"text":"","voice":"af","speed":1},
 "root":{"type":"div","children":[{"type":"TextArea","props":{"bind":"text"}},
  {"type":"Select","props":{"bind":"voice","options":["af","am"]}},{"type":"TextInput","props":{"bind":"voice"}},
  {"type":"Slider","props":{"bind":"speed","min":0.5,"max":2,"step":0.1}}]}}`

const converterPage = `{"schema":1,"id":"vocos","state":{"audio":null,"bandwidth":"1.5"},
 "root":{"type":"div","children":[{"type":"FileInput","props":{"bind":"audio"}}]}}`

type fakePages struct {
	pages []Page
	sent  []map[string]any
}

func (f *fakePages) Pages(context.Context) ([]Page, error) { return f.pages, nil }
func (f *fakePages) Generate(_ context.Context, _ Page, body map[string]any) ([]byte, error) {
	raw, _ := json.Marshal(body)
	var m map[string]any
	_ = json.Unmarshal(raw, &m)
	f.sent = append(f.sent, m)
	return fakeWav(), nil
}

func pagesFixture() *fakePages {
	return &fakePages{pages: []Page{
		{ID: "musicgen-tts", Name: "MusicGen", Ready: true, Route: "musicgen", Omit: []string{"use_random_seed"}, JSON: []byte(musicPage)},
		{ID: "kok", Name: "Kok", Speech: true, Ready: true, Route: "kok", JSON: []byte(speechPage)},
		{ID: "vocos", Name: "Vocos", Ready: true, Route: "vocos_wav", JSON: []byte(converterPage)},
		{ID: "broken", Name: "Broken", Ready: true, JSON: []byte(`not json`)},
	}}
}

func TestPagesBecomeCapabilities(t *testing.T) {
	cs := connectWith(t, Options{Providers: []Provider{PagesProvider(pagesFixture())}}, nil)
	out := listText(t, cs, nil)
	for _, want := range []string{"ext:musicgen-tts | audio | Python | ready", "ext:kok | tts | Python | ready"} {
		if !strings.Contains(out, want) {
			t.Fatalf("missing %q in:\n%s", want, out)
		}
	}
	if strings.Contains(out, "vocos") || strings.Contains(out, "broken") {
		t.Fatalf("a page with no text prompt, or a broken one, is offered:\n%s", out)
	}
	// A model inside an engine is findable, and "audio" answers a search for sound effects or music.
	for _, args := range []map[string]any{{"query": "audiogen"}, {"kind": "sfx"}, {"kind": "music"}} {
		if got := listText(t, cs, args); !strings.Contains(got, "ext:musicgen-tts") || strings.Contains(got, "ext:kok") {
			t.Fatalf("%v:\n%s", args, got)
		}
	}
	d := firstText(call(t, cs, "describe_capability", map[string]any{"id": "ext:musicgen-tts"}))
	for _, want := range []string{
		"model_name (enum, one of facebook/musicgen-small|facebook/audiogen-medium, default facebook/musicgen-small): Model",
		"duration (int, 1..30, default 10): Seconds", "cfg_coef (float, 0..10, default 3)", "multi_band (bool, default false)",
		"device (enum, one of auto|cpu, default auto)", "(computed) cannot be set here", "seed (int): random when left out",
		"Audio inputs (melody) cannot be sent", "may download its weights",
	} {
		if !strings.Contains(d, want) {
			t.Fatalf("missing %q in:\n%s", want, d)
		}
	}
	for _, no := range []string{"- text", "- computed", "- tab", "- melody", "- level", "- not_in_state", "use_random_seed"} {
		if strings.Contains(d, no) {
			t.Fatalf("%q should not be a parameter:\n%s", no, d)
		}
	}
	k := firstText(call(t, cs, "describe_capability", map[string]any{"id": "ext:kok"}))
	if !strings.Contains(k, "voice (optional): one of af, am") || strings.Contains(k, "- voice") || !strings.Contains(k, "speed (float, 0.5..2, default 1)") {
		t.Fatal(k)
	}
	if r := call(t, cs, "describe_capability", map[string]any{"id": "ext:vocos"}); !r.IsError {
		t.Fatal("a converter was described")
	}
}

func TestPageRunSendsWhatThePageWould(t *testing.T) {
	f := pagesFixture()
	cs := connectWith(t, Options{Providers: []Provider{PagesProvider(f)}}, nil)
	res := run(t, cs, "ext:musicgen-tts", "glass breaking", map[string]any{"model_name": "facebook/audiogen-medium", "duration": 3})
	if res.IsError {
		t.Fatal(firstText(res))
	}
	b := f.sent[0]
	if b["text"] != "glass breaking" || b["model_name"] != "facebook/audiogen-medium" || b["duration"] != 3.0 || b["cfg_coef"] != 3.0 || b["tab"] != "one" {
		t.Fatalf("body = %v", b)
	}
	if _, has := b["use_random_seed"]; has {
		t.Fatal("an omitted field was sent")
	}
	if v, has := b["melody"]; !has || v != nil {
		t.Fatalf("the page's sample file must not be sent: %v", v)
	}
	if b["seed"] == 0.0 || !strings.Contains(firstText(res), "Seed ") {
		t.Fatalf("no random seed: %v %q", b["seed"], firstText(res))
	}
	if r := run(t, cs, "ext:musicgen-tts", "x", map[string]any{"seed": 42}); r.IsError || f.sent[1]["seed"] != 42.0 {
		t.Fatalf("the given seed was lost: %v", f.sent)
	}
	if r := call(t, cs, "run_capability", map[string]any{"id": "ext:kok", "prompt": "hi", "voice": "am"}); r.IsError || f.sent[2]["voice"] != "am" {
		t.Fatalf("voice: %v", firstText(r))
	}
	if _, has := f.sent[2]["use_random_seed"]; has {
		t.Fatal("a field the page does not have was sent")
	}
	n := len(f.sent)
	if r := run(t, cs, "ext:musicgen-tts", "x", map[string]any{"duration": 99}); !r.IsError || len(f.sent) != n {
		t.Fatal("out of range reached the engine")
	}
}

func TestLongChoiceListsAreCut(t *testing.T) {
	values := make([]string, 1200)
	for i := range values {
		values[i] = "language-code"
	}
	s := formatParam(Param{Name: "language", Type: "enum", Values: values})
	if len(s) > 1000 || !strings.Contains(s, "1200 choices") {
		t.Fatalf("%d: %s", len(s), s)
	}
	err := checkValue(Param{Name: "language", Type: "enum", Values: values}, "nope")
	if err == nil || len(err.Error()) > 1000 {
		t.Fatalf("%v", err)
	}
}

// What the record omits is not a parameter (a page's model-loading and download fields), a token is
// never one, and a field a preview call also takes stays one (VALL-E X previews its own text).
func TestOmittedAndSecretFieldsAreNotParameters(t *testing.T) {
	page := `{"schema":1,"id":"sa","state":{"text":"","steps":8,"repo":"x","token":"","api_key":""},
	 "root":{"type":"div","children":[
	  {"type":"TextArea","props":{"bind":"text"}},{"type":"Slider","props":{"bind":"steps","min":1,"max":100,"step":1}},
	  {"type":"TextInput","props":{"bind":"repo"}},
	  {"type":"TextInput","props":{"bind":"token"}},{"type":"TextInput","props":{"bind":"api_key"}},
	  {"type":"Button","props":{"onClick":{"call":"ext:preview","args":{"text":"text","steps":"steps"}}}}
	 ]}}`
	m, ok := parsePage(Page{ID: "sa", Omit: []string{"repo", "token"}, JSON: []byte(page)})
	if !ok || m.prompt != "text" {
		t.Fatalf("not parsed: %+v", m)
	}
	var names []string
	for _, p := range m.params {
		names = append(names, p.Name)
	}
	if strings.Join(names, ",") != "steps" {
		t.Fatalf("params = %v", names)
	}
}

func TestASeedInTheStateWithNoControlIsStillRandom(t *testing.T) {
	f := &fakePages{pages: []Page{{ID: "p", Name: "P", Ready: true, NeedsLoad: true, Omit: []string{"use_random_seed"},
		JSON: []byte(`{"state":{"text":"","seed":0,"use_random_seed":true},"root":{"type":"div","children":[{"type":"TextArea","props":{"bind":"text"}}]}}`)}}}
	cs := connectWith(t, Options{Providers: []Provider{PagesProvider(f)}}, nil)
	d := firstText(call(t, cs, "describe_capability", map[string]any{"id": "ext:p"}))
	if !strings.Contains(d, "seed (int): random when left out") || !strings.Contains(d, "runs only a loaded model") {
		t.Fatal(d)
	}
	if r := run(t, cs, "ext:p", "x", nil); r.IsError || f.sent[0]["seed"] == 0.0 {
		t.Fatalf("seed not randomized: %v", f.sent)
	}
}
