package mcp

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	sdk "github.com/modelcontextprotocol/go-sdk/mcp"
)

// fakeControl stands in for the control API: a status answer and a speech route that records
// the body it got. No engine runs.
type fakeControl struct {
	models   []map[string]any
	statusEr error
	posts    []map[string]any
	postErr  error
	audio    []byte
}

func (f *fakeControl) GetJSON(_ context.Context, path string, out any) error {
	if path != "/api/audiocpp/status" {
		return fmt.Errorf("unexpected GET %s", path)
	}
	if f.statusEr != nil {
		return f.statusEr
	}
	data, _ := json.Marshal(map[string]any{"ready": true, "models": f.models})
	return json.Unmarshal(data, out)
}

func (f *fakeControl) PostJSON(_ context.Context, path string, body, out any) error {
	if path == "/api/audiocpp/transcribe" {
		raw, _ := json.Marshal(body)
		var m map[string]any
		_ = json.Unmarshal(raw, &m)
		f.posts = append(f.posts, m)
		return json.Unmarshal([]byte(`{"text":"hello world","seconds":1.5}`), out)
	}
	if path != "/api/audiocpp/speech" {
		return fmt.Errorf("unexpected POST %s", path)
	}
	raw, _ := json.Marshal(body)
	var m map[string]any
	_ = json.Unmarshal(raw, &m)
	f.posts = append(f.posts, m)
	if f.postErr != nil {
		return f.postErr
	}
	wav := f.audio
	if wav == nil {
		wav = fakeWav()
	}
	data, _ := json.Marshal(map[string]any{"audio": base64.StdEncoding.EncodeToString(wav), "seconds": 2.5, "model": m["model"]})
	return json.Unmarshal(data, out)
}

// catalog is n not installed speech models plus a few installed ones of every kind.
func catalog(n int) []map[string]any {
	var ms []map[string]any
	for i := 0; i < n; i++ {
		ms = append(ms, map[string]any{"id": fmt.Sprintf("tts_family_%03d_q8", i), "name": fmt.Sprintf("Family %03d Q8", i),
			"installed": false, "task": "tts", "family": fmt.Sprintf("family-%03d", i), "size_mb": 900, "license": "MIT"})
	}
	ms = append(ms,
		map[string]any{"id": "stable_audio_3_small_sfx_q8_0", "name": "Stable Audio 3 Small SFX Q8_0", "installed": true, "task": "sfx",
			"family": "stable_audio", "size_mb": 1605, "license": "stability-community", "commercial_use": "conditional",
			"options": []map[string]any{
				{"name": "duration_sec", "type": "float", "description": "length of the clip in seconds", "default": 6, "min": 1, "max": 47},
				{"name": "num_inference_steps", "type": "int", "default": 8, "min": 1, "max": 100},
				{"name": "seed", "type": "int", "min": 0},
				{"name": "mode", "type": "enum", "values": []string{"fast", "good"}},
				{"name": "negative_prompt", "type": "string", "required": true, "description": "what to avoid"},
			}},
		map[string]any{"id": "moss_soundeffect_q8_0", "name": "MOSS-SoundEffect v2 Q8_0", "installed": false, "task": "sfx", "family": "moss"},
		map[string]any{"id": "kokoro", "name": "Kokoro", "installed": true, "task": "tts", "family": "kokoro", "voices": []string{"af_heart", "am_adam"}, "default_voice": "af_heart"},
		map[string]any{"id": "demucs", "name": "Demucs", "installed": true, "task": "sep", "family": "demucs"},
	)
	return ms
}

func connectWith(t *testing.T, o Options, b *Backend) *sdk.ClientSession {
	t.Helper()
	ctx, cancel := context.WithCancel(context.Background())
	t.Cleanup(cancel)
	ct, st := sdk.NewInMemoryTransports()
	ss, err := NewWith(b, o).Connect(ctx, st, nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = ss.Close() })
	cs, err := sdk.NewClient(&sdk.Implementation{Name: "test"}, nil).Connect(ctx, ct, nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = cs.Close() })
	return cs
}

func toolsJSON(t *testing.T, cs *sdk.ClientSession) (string, []string) {
	t.Helper()
	res, err := cs.ListTools(context.Background(), nil)
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := json.Marshal(res.Tools)
	var names []string
	for _, tool := range res.Tools {
		names = append(names, tool.Name)
	}
	return string(raw), names
}

// The tool list is the same size whether the app has 3 models or 600: that is the point.
func TestToolListDoesNotGrowWithTheCatalog(t *testing.T) {
	small := connectWith(t, Options{Providers: []Provider{AudioCPPProvider(&fakeControl{models: catalog(0)})}}, nil)
	big := connectWith(t, Options{Providers: []Provider{AudioCPPProvider(&fakeControl{models: catalog(600)})}}, nil)
	a, names := toolsJSON(t, small)
	b, _ := toolsJSON(t, big)
	if a != b {
		t.Fatal("the tool list changed with the catalog")
	}
	if strings.Join(names, ",") != "describe_capability,list_capabilities,run_capability" &&
		len(names) != 3 {
		t.Fatalf("tools = %v", names)
	}
	t.Logf("tool list: %d bytes", len(a))
	if len(a) > 3500 {
		t.Fatalf("the three tools take %d bytes of schema; keep them small", len(a))
	}
}

func TestSpeechToolsStayWithABackendAndProvidersJoin(t *testing.T) {
	b, _ := NewBackend("http://127.0.0.1:1/v1")
	cs := connectWith(t, Options{Providers: []Provider{AudioCPPProvider(&fakeControl{})}}, b)
	_, names := toolsJSON(t, cs)
	if len(names) != 6 {
		t.Fatalf("tools = %v", names)
	}
	_, names = toolsJSON(t, connectWith(t, Options{}, b))
	if len(names) != 3 {
		t.Fatalf("without providers the server must be the old one: %v", names)
	}
}

func listText(t *testing.T, cs *sdk.ClientSession, args map[string]any) string {
	t.Helper()
	res := call(t, cs, "list_capabilities", args)
	if res.IsError {
		t.Fatalf("list failed: %s", firstText(res))
	}
	return firstText(res)
}

func TestListShowsInstalledAudioPromptModelsFirstAndSmall(t *testing.T) {
	cs := connectWith(t, Options{Providers: []Provider{AudioCPPProvider(&fakeControl{models: catalog(600)})}}, nil)
	out := listText(t, cs, nil)
	if len(out) > maxListChars {
		t.Fatalf("answer is %d characters", len(out))
	}
	for _, want := range []string{
		"audiocpp:stable_audio_3_small_sfx_q8_0 | sfx | audio.cpp | ready",
		"audiocpp:kokoro | tts | audio.cpp | ready",
		"sfx 1, tts 1", // counts per kind, installed only
		"601 matching models are not installed",
	} {
		if !strings.Contains(out, want) {
			t.Fatalf("missing %q in:\n%s", want, out)
		}
	}
	if strings.Contains(out, "demucs") {
		t.Fatal("a model that takes audio is offered")
	}
	if strings.Contains(out, "tts_family_000") || strings.Contains(out, "moss_soundeffect") {
		t.Fatal("a model that is not installed is listed by default")
	}
}

func TestListFiltersPagesAndCaps(t *testing.T) {
	cs := connectWith(t, Options{Providers: []Provider{AudioCPPProvider(&fakeControl{models: catalog(600)})}}, nil)

	out := listText(t, cs, map[string]any{"kind": "sfx", "include_not_installed": true})
	if !strings.Contains(out, "moss_soundeffect_q8_0 | sfx | audio.cpp | not installed") || strings.Contains(out, "kokoro") {
		t.Fatalf("kind filter:\n%s", out)
	}
	if !strings.Contains(listText(t, cs, map[string]any{"query": "KOKORO"}), "audiocpp:kokoro") {
		t.Fatal("query is not case-insensitive")
	}
	if !strings.Contains(listText(t, cs, map[string]any{"query": "stable audio sfx"}), "stable_audio_3_small_sfx") {
		t.Fatal("every word of a query must match, in any order")
	}
	if got := listText(t, cs, map[string]any{"query": "nothing like this"}); !strings.HasPrefix(got, "No capability matches.") {
		t.Fatal(got)
	}

	// 600 not installed models: pages of 50, never more than the cap, and the next offset is named.
	page := listText(t, cs, map[string]any{"include_not_installed": true, "kind": "tts", "limit": 500})
	if n := strings.Count(page, "\n"); n > listMax+3 {
		t.Fatalf("%d lines", n)
	}
	if len(page) > maxListChars+200 {
		t.Fatalf("answer is %d characters", len(page))
	}
	if !strings.Contains(page, "More: repeat with offset") && !strings.Contains(page, "cut at") {
		t.Fatalf("no way to the next page:\n%s", page[len(page)-200:])
	}
	if got := listText(t, cs, map[string]any{"include_not_installed": true, "offset": 10000}); !strings.HasPrefix(got, "Nothing at offset") {
		t.Fatal(got)
	}
}

func TestOneProviderFailingDoesNotHideTheOthers(t *testing.T) {
	good := &fakeControl{models: catalog(0)}
	bad := &fakeControl{statusEr: errors.New("the core is not running")}
	cs := connectWith(t, Options{Providers: []Provider{namedProvider{"broken", AudioCPPProvider(bad)}, AudioCPPProvider(good)}}, nil)
	out := listText(t, cs, nil)
	if !strings.Contains(out, "audiocpp:kokoro") || !strings.Contains(out, "Note: broken is unavailable: the core is not running") {
		t.Fatal(out)
	}
}

// namedProvider renames a provider so two of one kind can be told apart.
type namedProvider struct {
	name string
	Provider
}

func (n namedProvider) Name() string { return n.name }

func TestDescribe(t *testing.T) {
	cs := connectWith(t, Options{Providers: []Provider{AudioCPPProvider(&fakeControl{models: catalog(3)})}}, nil)
	res := call(t, cs, "describe_capability", map[string]any{"id": "audiocpp:stable_audio_3_small_sfx_q8_0"})
	out := firstText(res)
	for _, want := range []string{"| sfx | audio.cpp | ready", "description of the sound effect", "voice: none",
		"duration_sec (float, 1..47, default 6)", "num_inference_steps (int, 1..100, default 8)",
		"mode (enum, one of fast|good)", "negative_prompt (string, REQUIRED)", "commercial: conditional", "Commercial use: conditional"} {
		if !strings.Contains(out, want) {
			t.Fatalf("missing %q in:\n%s", want, out)
		}
	}
	if len(out) > maxDetailChars+10 {
		t.Fatalf("%d characters", len(out))
	}
	if k := firstText(call(t, cs, "describe_capability", map[string]any{"id": "audiocpp:kokoro"})); !strings.Contains(k, "af_heart, am_adam") {
		t.Fatal(k)
	}
	if m := firstText(call(t, cs, "describe_capability", map[string]any{"id": "audiocpp:moss_soundeffect_q8_0"})); !strings.Contains(m, "NOT INSTALLED") {
		t.Fatal(m)
	}
	for _, id := range []string{"", "kokoro", "nope:kokoro", "audiocpp:", "audiocpp:missing", "audiocpp:demucs", strings.Repeat("a", 500)} {
		r := call(t, cs, "describe_capability", map[string]any{"id": id})
		if !r.IsError {
			t.Fatalf("%q: not refused: %s", id, firstText(r))
		}
	}
}

func run(t *testing.T, cs *sdk.ClientSession, id, prompt string, params map[string]any) *sdk.CallToolResult {
	t.Helper()
	args := map[string]any{"id": id, "prompt": prompt}
	if params != nil {
		args["params"] = params
	}
	return call(t, cs, "run_capability", args)
}

func TestRunChecksBeforeTheEngineSeesAnything(t *testing.T) {
	fc := &fakeControl{models: catalog(0)}
	cs := connectWith(t, Options{Providers: []Provider{AudioCPPProvider(fc)}}, nil)
	const sfx = "audiocpp:stable_audio_3_small_sfx_q8_0"
	ok := map[string]any{"negative_prompt": "speech"}
	with := func(k string, v any) map[string]any {
		m := map[string]any{"negative_prompt": "speech"}
		m[k] = v
		return m
	}
	bad := []struct {
		name   string
		id     string
		prompt string
		params map[string]any
		want   string
	}{
		{"empty prompt", sfx, "  ", ok, "prompt is required"},
		{"long prompt", sfx, strings.Repeat("x", MaxTextChars+1), ok, "at most 5000"},
		{"unknown param", sfx, "rain", with("loudness", 3), `no param "loudness"; it has duration_sec, mode`},
		{"out of range", sfx, "rain", with("duration_sec", 500), "at most 47"},
		{"below range", sfx, "rain", with("duration_sec", 0), "at least 1"},
		{"fraction for int", sfx, "rain", with("num_inference_steps", 2.5), "whole number"},
		{"text for number", sfx, "rain", with("duration_sec", "long"), "is a number"},
		{"not in enum", sfx, "rain", with("mode", "slow"), "one of fast, good"},
		{"required missing", sfx, "rain", nil, `param "negative_prompt" is required`},
		{"not installed", "audiocpp:moss_soundeffect_q8_0", "rain", nil, "not installed"},
	}
	for _, c := range bad {
		r := run(t, cs, c.id, c.prompt, c.params)
		if !r.IsError || !strings.Contains(firstText(r), c.want) {
			t.Errorf("%s: error=%v %q, want %q", c.name, r.IsError, firstText(r), c.want)
		}
	}
	r := call(t, cs, "run_capability", map[string]any{"id": sfx, "prompt": "rain", "voice": "x", "params": ok})
	if !r.IsError || !strings.Contains(firstText(r), "no voices") {
		t.Errorf("voice: %q", firstText(r))
	}
	r = call(t, cs, "run_capability", map[string]any{"id": "audiocpp:kokoro", "prompt": "hi", "voice": "zz"})
	if !r.IsError || !strings.Contains(firstText(r), "af_heart") {
		t.Errorf("unknown voice: %q", firstText(r))
	}
	if len(fc.posts) != 0 {
		t.Fatalf("the engine saw %d requests that should have been refused first", len(fc.posts))
	}
}

func TestRunSendsTheCheckedRequestAndReturnsAudio(t *testing.T) {
	fc := &fakeControl{models: catalog(0)}
	cs := connectWith(t, Options{Providers: []Provider{AudioCPPProvider(fc)}}, nil)
	res := run(t, cs, "audiocpp:stable_audio_3_small_sfx_q8_0", "a dog barking in the distance",
		map[string]any{"duration_sec": 4, "num_inference_steps": 8, "negative_prompt": "speech"})
	if res.IsError {
		t.Fatal(firstText(res))
	}
	var audio *sdk.AudioContent
	for _, c := range res.Content {
		if a, ok := c.(*sdk.AudioContent); ok {
			audio = a
		}
	}
	if audio == nil || audio.MIMEType != "audio/wav" || string(audio.Data[:4]) != "RIFF" {
		t.Fatalf("no wav in %+v", res.Content)
	}
	if !strings.Contains(firstText(res), "2.5 s") {
		t.Fatal(firstText(res))
	}
	if len(fc.posts) != 1 {
		t.Fatalf("%d posts", len(fc.posts))
	}
	p := fc.posts[0]
	opts, _ := p["options"].(map[string]any)
	if p["model"] != "stable_audio_3_small_sfx_q8_0" || p["input"] != "a dog barking in the distance" || p["inline"] != true ||
		opts["duration_sec"] != 4.0 || opts["negative_prompt"] != "speech" {
		t.Fatalf("body = %v", p)
	}
	// A speech model with a voice.
	res = call(t, cs, "run_capability", map[string]any{"id": "audiocpp:kokoro", "prompt": "hello", "voice": "am_adam"})
	if res.IsError || fc.posts[1]["voice"] != "am_adam" {
		t.Fatalf("%v %v", firstText(res), fc.posts)
	}
}

func TestRunEngineFailuresAndBadAudioAreErrorsNotCrashes(t *testing.T) {
	fc := &fakeControl{models: catalog(0), postErr: errors.New("the audio.cpp server is busy with another generation")}
	cs := connectWith(t, Options{Providers: []Provider{AudioCPPProvider(fc)}}, nil)
	args := map[string]any{"id": "audiocpp:kokoro", "prompt": "hi"}
	r := call(t, cs, "run_capability", args)
	if !r.IsError || !strings.Contains(firstText(r), "busy") {
		t.Fatal(firstText(r))
	}
	fc.postErr, fc.audio = nil, []byte("not a wav file at all")
	r = call(t, cs, "run_capability", args)
	if !r.IsError || !strings.Contains(firstText(r), "not with a WAV") {
		t.Fatal(firstText(r))
	}
	fc.audio = append(fakeWav(), make([]byte, MaxAudioBytes)...)
	r = call(t, cs, "run_capability", args)
	if !r.IsError || !strings.Contains(firstText(r), "larger than") {
		t.Fatal(firstText(r))
	}
}

// The speech API (Backend) is a provider too: same three tools for the models it lists.
func TestSpeechAPIProvider(t *testing.T) {
	var got map[string]any
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/v1/models":
			_, _ = w.Write([]byte(`{"data":[{"id":"kokoro"},{"id":"chatterbox"}]}`))
		case "/v1/audio/speech":
			_ = json.NewDecoder(r.Body).Decode(&got)
			_, _ = w.Write(fakeWav())
		default:
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(ts.Close)
	b, err := NewBackend(ts.URL + "/v1")
	if err != nil {
		t.Fatal(err)
	}
	cs := connectWith(t, Options{Providers: []Provider{SpeechAPIProvider(b)}}, nil)
	if out := listText(t, cs, nil); !strings.Contains(out, "speech-api:kokoro | tts | speech API | ready") {
		t.Fatal(out)
	}
	if out := firstText(call(t, cs, "describe_capability", map[string]any{"id": "speech-api:kokoro"})); !strings.Contains(out, "speed (float, 0.25..4, default 1)") {
		t.Fatal(out)
	}
	if r := run(t, cs, "speech-api:kokoro", "hello", map[string]any{"speed": 1.5}); r.IsError || got["speed"] != 1.5 || got["model"] != "kokoro" {
		t.Fatalf("%v %v", firstText(r), got)
	}
	if r := run(t, cs, "speech-api:kokoro", "hello", map[string]any{"speed": 9}); !r.IsError {
		t.Fatal("speed out of range reached the API")
	}
	if r := call(t, cs, "describe_capability", map[string]any{"id": "speech-api:missing"}); !r.IsError {
		t.Fatal("unknown model described")
	}
}
