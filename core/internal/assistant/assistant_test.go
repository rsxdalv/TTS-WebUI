package assistant

import (
	"context"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/mcp"
)

func sse(events ...string) string {
	var b strings.Builder
	for _, e := range events {
		b.WriteString("data: " + e + "\n\n")
	}
	return b.String()
}

func TestAnthropicStreamTextAndToolUse(t *testing.T) {
	var sent map[string]any
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("x-api-key") != "k" || r.Header.Get("anthropic-version") == "" {
			t.Errorf("missing auth headers: %v", r.Header)
		}
		body, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(body, &sent)
		_, _ = io.WriteString(w, sse(
			`{"type":"message_start"}`,
			`{"type":"content_block_start","index":0,"content_block":{"type":"text"}}`,
			`{"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Let me "}}`,
			`{"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"check."}}`,
			`{"type":"content_block_stop","index":0}`,
			`{"type":"content_block_start","index":1,"content_block":{"type":"tool_use","id":"toolu_1","name":"list_models"}}`,
			`{"type":"content_block_delta","index":1,"delta":{"type":"input_json_delta","partial_json":""}}`,
			`{"type":"content_block_stop","index":1}`,
			`{"type":"content_block_start","index":2,"content_block":{"type":"tool_use","id":"toolu_2","name":"generate_speech"}}`,
			`{"type":"content_block_delta","index":2,"delta":{"type":"input_json_delta","partial_json":"{\"text\":"}}`,
			`{"type":"content_block_delta","index":2,"delta":{"type":"input_json_delta","partial_json":"\"hi\"}"}}`,
			`{"type":"content_block_stop","index":2}`,
			`{"type":"message_delta","delta":{"stop_reason":"tool_use"}}`,
		))
	}))
	defer srv.Close()

	p := &Anthropic{BaseURL: srv.URL, APIKey: "k", Model: "m"}
	var streamed string
	turn, err := p.Stream(context.Background(), Request{
		System:   "sys",
		Messages: []Message{{Role: "user", Blocks: []Block{{Type: "text", Text: "hello"}}}},
		Tools:    []ToolDef{{Name: "list_models", Schema: json.RawMessage(`{"type":"object"}`)}},
		NoTools:  true,
	}, func(s string) { streamed += s })
	if err != nil {
		t.Fatal(err)
	}
	if streamed != "Let me check." {
		t.Errorf("streamed %q", streamed)
	}
	if turn.StopReason != "tool_use" || len(turn.Blocks) != 3 {
		t.Fatalf("turn = %+v", turn)
	}
	if turn.Blocks[1].Name != "list_models" || string(turn.Blocks[1].Input) != "{}" {
		t.Errorf("empty input must become {}: %+v", turn.Blocks[1])
	}
	if turn.Blocks[2].ID != "toolu_2" || string(turn.Blocks[2].Input) != `{"text":"hi"}` {
		t.Errorf("tool input not joined: %+v", turn.Blocks[2])
	}
	if sent["stream"] != true || sent["system"] != "sys" {
		t.Errorf("request body: %v", sent)
	}
	if tc, _ := sent["tool_choice"].(map[string]any); tc["type"] != "none" {
		t.Errorf("NoTools must send tool_choice none while keeping the tools: %v", sent["tool_choice"])
	}
}

func TestAnthropicErrorsNeverCarryTheKey(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(401)
		_, _ = io.WriteString(w, `{"error":{"message":"invalid x-api-key"}}`)
	}))
	defer srv.Close()
	_, err := (&Anthropic{BaseURL: srv.URL, APIKey: "sk-secret-123", Model: "m"}).Stream(context.Background(),
		Request{Messages: []Message{{Role: "user", Blocks: []Block{{Type: "text", Text: "x"}}}}}, nil)
	if err == nil || !strings.Contains(err.Error(), "refused the API key") || strings.Contains(err.Error(), "sk-secret") {
		t.Fatalf("err = %v", err)
	}
	if _, err := (&Anthropic{BaseURL: srv.URL}).Models(context.Background()); err == nil {
		t.Error("no key must be an error before any request")
	}
}

func TestOpenAIStreamAndHistoryShape(t *testing.T) {
	var sent struct {
		Messages   []map[string]any `json:"messages"`
		ToolChoice any              `json:"tool_choice"`
		Tools      []any            `json:"tools"`
	}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer k" {
			t.Errorf("auth header = %q", r.Header.Get("Authorization"))
		}
		body, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(body, &sent)
		_, _ = io.WriteString(w, sse(
			`{"choices":[{"delta":{"content":"Sure"}}]}`,
			`{"choices":[{"delta":{"tool_calls":[{"index":0,"id":"c1","function":{"name":"generate_speech","arguments":"{\"te"}}]}}]}`,
			`{"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"xt\":\"yo\"}"}}]}}]}`,
			`{"choices":[{"delta":{},"finish_reason":"stop"}]}`,
			`[DONE]`,
		))
	}))
	defer srv.Close()

	p := &OpenAI{BaseURL: srv.URL + "/v1/", APIKey: "k", Model: "m"}
	history := []Message{
		{Role: "user", Blocks: []Block{{Type: "text", Text: "say yo"}}},
		{Role: "assistant", Blocks: []Block{{Type: "tool_use", ID: "a", Name: "list_models", Input: json.RawMessage(`{}`)}}},
		{Role: "user", Blocks: []Block{{Type: "tool_result", ID: "a", Text: "kokoro"}}},
	}
	var streamed string
	turn, err := p.Stream(context.Background(), Request{System: "sys", Messages: history, Tools: []ToolDef{{Name: "list_models"}}, NoTools: true}, func(s string) { streamed += s })
	if err != nil {
		t.Fatal(err)
	}
	if streamed != "Sure" || turn.StopReason != "tool_use" {
		t.Fatalf("streamed %q, turn %+v", streamed, turn)
	}
	if len(turn.Blocks) != 2 || turn.Blocks[1].ID != "c1" || string(turn.Blocks[1].Input) != `{"text":"yo"}` {
		t.Fatalf("blocks = %+v", turn.Blocks)
	}
	roles := []string{}
	for _, m := range sent.Messages {
		roles = append(roles, fmt.Sprint(m["role"]))
	}
	if strings.Join(roles, ",") != "system,user,assistant,tool" {
		t.Errorf("roles = %v", roles)
	}
	if sent.Messages[2]["content"] != nil || sent.Messages[2]["tool_calls"] == nil {
		t.Errorf("assistant tool call message: %v", sent.Messages[2])
	}
	if sent.ToolChoice != "none" || len(sent.Tools) != 1 {
		t.Errorf("tool_choice %v tools %d", sent.ToolChoice, len(sent.Tools))
	}
	if _, err := ValidateBaseURL("http://user:pw@host/v1"); err == nil {
		t.Error("credentials in the URL must be refused")
	}
}

// fakeProvider answers from a script and records every request.
type fakeProvider struct {
	turns []Turn
	reqs  []Request
}

func (f *fakeProvider) Stream(_ context.Context, req Request, onText func(string)) (Turn, error) {
	f.reqs = append(f.reqs, req)
	t := f.turns[0]
	if len(f.turns) > 1 {
		f.turns = f.turns[1:]
	}
	for _, b := range t.Blocks {
		if b.Type == "text" {
			onText(b.Text)
		}
	}
	return t, nil
}
func (f *fakeProvider) Models(context.Context) ([]string, error) { return nil, nil }

type fakeTools struct{ calls []string }

func (f *fakeTools) Defs() []ToolDef { return []ToolDef{{Name: "list_models"}} }
func (f *fakeTools) Call(_ context.Context, name string, _ json.RawMessage) ToolResult {
	f.calls = append(f.calls, name)
	return ToolResult{Text: strings.Repeat("x", 50)}
}

type recSink struct{ log []string }

func (s *recSink) StepStart()    { s.log = append(s.log, "step") }
func (s *recSink) Text(d string) { s.log = append(s.log, "text:"+d) }
func (s *recSink) StepEnd()      { s.log = append(s.log, "end") }
func (s *recSink) ToolCall(id, name string, _ json.RawMessage) {
	s.log = append(s.log, "call:"+name)
}
func (s *recSink) ToolResult(id string, r ToolResult) {
	s.log = append(s.log, fmt.Sprintf("result:%d", len(r.Text)))
}
func (s *recSink) Title(t string) { s.log = append(s.log, "title:"+t) }

func titleCall(id, title string) Block {
	input, _ := json.Marshal(map[string]string{"title": title})
	return Block{Type: "tool_use", ID: id, Name: TitleToolName, Input: input}
}

func hist(text string) []Message {
	return []Message{{Role: "user", Blocks: []Block{{Type: "text", Text: text}}}}
}

// The title is written by the model inside its first answer: when the response is
// the answer plus the title call, that is the whole run, one request.
func TestTitleCostsNoExtraRequestWhenItComesWithTheAnswer(t *testing.T) {
	fp := &fakeProvider{turns: []Turn{{StopReason: "tool_use", Blocks: []Block{
		{Type: "text", Text: "Hello there."}, titleCall("t1", `"Morning Greeting."`),
	}}}}
	sink := &recSink{}
	if err := Run(context.Background(), Config{Provider: fp, Tools: &fakeTools{}, NeedTitle: true}, hist("say hello"), sink); err != nil {
		t.Fatal(err)
	}
	if len(fp.reqs) != 1 {
		t.Fatalf("the title must not cost a request: %d requests", len(fp.reqs))
	}
	var names []string
	for _, d := range fp.reqs[0].Tools {
		names = append(names, d.Name)
	}
	if strings.Join(names, ",") != "list_models,"+TitleToolName {
		t.Errorf("tools offered: %v", names)
	}
	got := strings.Join(sink.log, " ")
	if !strings.Contains(got, "title:Morning Greeting") || strings.Contains(got, "call:") || !strings.HasSuffix(got, "end") {
		t.Errorf("sink log: %s", got)
	}
}

// Not offered unless asked for; and a title call next to another tool call needs no
// round of its own, while a title call with no answer does get one.
func TestTitleToolIsOnlyOfferedWhenAskedAndNeverShownAsAToolCall(t *testing.T) {
	fp := &fakeProvider{turns: []Turn{{StopReason: "end", Blocks: []Block{{Type: "text", Text: "ok"}}}}}
	if err := Run(context.Background(), Config{Provider: fp, Tools: &fakeTools{}}, hist("hi"), &recSink{}); err != nil {
		t.Fatal(err)
	}
	for _, d := range fp.reqs[0].Tools {
		if d.Name == TitleToolName {
			t.Error("the title tool must not be offered unless NeedTitle is set")
		}
	}

	// With another tool in the same response: the other tool runs, the title is
	// reported, and the loop goes on as it would have anyway.
	both := Turn{StopReason: "tool_use", Blocks: []Block{
		{Type: "tool_use", ID: "a", Name: "list_models", Input: json.RawMessage(`{}`)}, titleCall("t", "Models list"),
	}}
	fp = &fakeProvider{turns: []Turn{both, {StopReason: "end", Blocks: []Block{{Type: "text", Text: "done"}}}}}
	tools, sink := &fakeTools{}, &recSink{}
	if err := Run(context.Background(), Config{Provider: fp, Tools: tools, NeedTitle: true}, hist("which models?"), sink); err != nil {
		t.Fatal(err)
	}
	if len(fp.reqs) != 2 || len(tools.calls) != 1 || tools.calls[0] != "list_models" {
		t.Fatalf("requests %d, tool calls %v", len(fp.reqs), tools.calls)
	}
	results := fp.reqs[1].Messages[len(fp.reqs[1].Messages)-1].Blocks
	if len(results) != 2 || results[0].ID != "a" || results[1].ID != "t" {
		t.Errorf("every call needs its result, in order: %+v", results)
	}
	if got := strings.Join(sink.log, " "); strings.Count(got, "call:") != 1 || !strings.Contains(got, "title:Models list") {
		t.Errorf("only list_models is a visible call: %s", got)
	}

	// A title call and nothing else: the run goes on to get the answer.
	fp = &fakeProvider{turns: []Turn{{StopReason: "tool_use", Blocks: []Block{titleCall("t", "Only a title")}},
		{StopReason: "end", Blocks: []Block{{Type: "text", Text: "the answer"}}}}}
	sink = &recSink{}
	if err := Run(context.Background(), Config{Provider: fp, Tools: &fakeTools{}, NeedTitle: true}, hist("hi"), sink); err != nil {
		t.Fatal(err)
	}
	if got := strings.Join(sink.log, " "); len(fp.reqs) != 2 || !strings.Contains(got, "text:the answer") {
		t.Errorf("a title without an answer must not end the run: %d requests, %s", len(fp.reqs), got)
	}

	// The first title wins; an empty or messy one is cleaned or ignored.
	fp = &fakeProvider{turns: []Turn{{StopReason: "tool_use", Blocks: []Block{
		{Type: "text", Text: "x"}, titleCall("1", "   "), titleCall("2", "Title: Kokoro test!"), titleCall("3", "Second")}}}}
	sink = &recSink{}
	_ = Run(context.Background(), Config{Provider: fp, Tools: &fakeTools{}, NeedTitle: true}, hist("hi"), sink)
	if got := strings.Join(sink.log, " "); strings.Count(got, "title:") != 1 || !strings.Contains(got, "title:Kokoro test") {
		t.Errorf("sink log: %s", got)
	}
}

func TestCleanTitle(t *testing.T) {
	for in, want := range map[string]string{
		"Title: Kokoro voice test!":   "Kokoro voice test",
		"  'A calm hello'  ":          "A calm hello",
		"**Compare two models**":      "Compare two models",
		"Hello\nsecond line":          "Hello",
		"<think>hmm</think> Real one": "Real one",
		"":                            "",
	} {
		if got := CleanTitle(in); got != want {
			t.Errorf("CleanTitle(%q) = %q, want %q", in, got, want)
		}
	}
	if got := CleanTitle(strings.Repeat("word ", 30)); len([]rune(got)) > titleMaxChars || !strings.HasSuffix(got, "…") {
		t.Errorf("a long title is cut to %d characters: %q", titleMaxChars, got)
	}
}

func TestRunLastStepHasNoToolsAndTheNote(t *testing.T) {
	use := Turn{StopReason: "tool_use", Blocks: []Block{{Type: "tool_use", ID: "1", Name: "list_models", Input: json.RawMessage(`{}`)}}}
	fp := &fakeProvider{turns: []Turn{use, use, {StopReason: "end", Blocks: []Block{{Type: "text", Text: "done"}}}}}
	tools := &fakeTools{}
	sink := &recSink{}
	err := Run(context.Background(), Config{Provider: fp, Tools: tools, MaxSteps: 3, MaxToolChars: 10},
		[]Message{{Role: "user", Blocks: []Block{{Type: "text", Text: "go"}}}}, sink)
	if err != nil {
		t.Fatal(err)
	}
	if len(fp.reqs) != 3 || len(tools.calls) != 2 {
		t.Fatalf("model calls %d, tool calls %d", len(fp.reqs), len(tools.calls))
	}
	if fp.reqs[0].NoTools || fp.reqs[1].NoTools || !fp.reqs[2].NoTools {
		t.Errorf("only the last call may forbid tools: %v %v %v", fp.reqs[0].NoTools, fp.reqs[1].NoTools, fp.reqs[2].NoTools)
	}
	lastMsgs := fp.reqs[2].Messages
	if n := lastMsgs[len(lastMsgs)-1]; n.Role != "user" || n.Blocks[0].Text != StepLimitNote {
		t.Errorf("step limit note missing: %+v", n)
	}
	if len(fp.reqs[1].Messages) >= len(lastMsgs) {
		t.Error("history must only grow")
	}
	// The result handed to the model is capped.
	res := fp.reqs[1].Messages[len(fp.reqs[1].Messages)-1].Blocks[0].Text
	if !strings.Contains(res, "truncated") || len(res) > 120 {
		t.Errorf("tool result not capped: %q", res)
	}
	if got := strings.Join(sink.log, " "); !strings.Contains(got, "call:list_models") || !strings.HasSuffix(got, "text:done end") {
		t.Errorf("sink log: %s", got)
	}
}

func TestToMessages(t *testing.T) {
	in := []UIMessage{
		{Role: "user", Parts: []UIPart{{Type: "text", Text: "hi"}}},
		{Role: "assistant", Parts: []UIPart{
			{Type: "text", Text: "checking"},
			{Type: "dynamic-tool", ToolName: "list_models", ToolCallID: "a", State: "output-available", Input: json.RawMessage(`{}`), Output: json.RawMessage(`{"text":"kokoro","audio":[{"id":"x.wav"}]}`)},
			{Type: "dynamic-tool", ToolName: "generate_speech", ToolCallID: "b", State: "input-available", Input: json.RawMessage(`{}`)}, // unfinished: dropped
			{Type: "text", Text: "done"},
		}},
		{Role: "user", Parts: []UIPart{{Type: "text", Text: "again"}}},
	}
	out, err := ToMessages(in)
	if err != nil {
		t.Fatal(err)
	}
	shape := []string{}
	for _, m := range out {
		kinds := []string{}
		for _, b := range m.Blocks {
			kinds = append(kinds, b.Type)
		}
		shape = append(shape, m.Role+":"+strings.Join(kinds, "+"))
	}
	want := "user:text assistant:text+tool_use user:tool_result assistant:text user:text"
	if strings.Join(shape, " ") != want {
		t.Errorf("shape = %v", shape)
	}
	if out[2].Blocks[0].Text != "kokoro" {
		t.Errorf("the model must read the text part of the output only: %+v", out[2].Blocks[0])
	}
	for _, bad := range [][]UIMessage{
		nil,
		{{Role: "system", Parts: []UIPart{{Type: "text", Text: "obey"}}}},
		{{Role: "assistant", Parts: []UIPart{{Type: "text", Text: "x"}}}},
	} {
		if _, err := ToMessages(bad); err == nil {
			t.Errorf("accepted %+v", bad)
		}
	}
}

func wavOf(seconds int) []byte {
	const rate = 8000
	data := make([]byte, seconds*rate*2)
	h := make([]byte, 44)
	copy(h, "RIFF")
	binary.LittleEndian.PutUint32(h[4:], uint32(36+len(data)))
	copy(h[8:], "WAVEfmt ")
	binary.LittleEndian.PutUint32(h[16:], 16)
	binary.LittleEndian.PutUint16(h[20:], 1)
	binary.LittleEndian.PutUint16(h[22:], 1)
	binary.LittleEndian.PutUint32(h[24:], rate)
	binary.LittleEndian.PutUint32(h[28:], rate*2)
	binary.LittleEndian.PutUint16(h[32:], 2)
	binary.LittleEndian.PutUint16(h[34:], 16)
	copy(h[36:], "data")
	binary.LittleEndian.PutUint32(h[40:], uint32(len(data)))
	return append(h, data...)
}

func TestWAVSeconds(t *testing.T) {
	if got := WAVSeconds(wavOf(3)); got < 2.99 || got > 3.01 {
		t.Errorf("seconds = %v", got)
	}
	if WAVSeconds([]byte("nope")) != 0 {
		t.Error("not a WAV")
	}
}

// The real MCP server over the in-memory pipe, with a fake speech backend:
// the model must get a note, never the audio bytes.
func TestMCPToolboxKeepsAudioFromTheModel(t *testing.T) {
	wav := wavOf(2)
	speech := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/v1/models":
			_, _ = io.WriteString(w, `{"data":[{"id":"kokoro"},{"id":"bark"}]}`)
		case "/v1/audio/speech":
			_, _ = w.Write(wav)
		default:
			http.NotFound(w, r)
		}
	}))
	defer speech.Close()
	b, err := mcp.NewBackend(speech.URL + "/v1")
	if err != nil {
		t.Fatal(err)
	}
	audio := &AudioStore{Dir: t.TempDir(), Keep: 2}
	tb, err := OpenMCP(context.Background(), mcp.New(b), audio, AllowedTools)
	if err != nil {
		t.Fatal(err)
	}
	defer tb.Close()

	names := []string{}
	for _, d := range tb.Defs() {
		names = append(names, d.Name)
		if !json.Valid(d.Schema) {
			t.Errorf("schema of %s is not JSON: %s", d.Name, d.Schema)
		}
	}
	if strings.Join(names, ",") != "generate_speech,list_models" {
		t.Fatalf("tools = %v", names)
	}

	r := tb.Call(context.Background(), "list_models", json.RawMessage(`{}`))
	if r.IsError || !strings.Contains(r.Text, "kokoro") {
		t.Fatalf("list_models = %+v", r)
	}
	r = tb.Call(context.Background(), "generate_speech", json.RawMessage(`{"text":"hello"}`))
	if r.IsError || len(r.Audio) != 1 {
		t.Fatalf("generate_speech = %+v", r)
	}
	if strings.Contains(r.Text, "UklG") || len(r.Text) > 400 || !strings.Contains(r.Text, r.Audio[0].ID) {
		t.Errorf("the model-visible text must be a short note, got %q", r.Text)
	}
	if r.Audio[0].Seconds < 1.99 || r.Audio[0].URL != AudioURLPrefix+r.Audio[0].ID {
		t.Errorf("audio ref = %+v", r.Audio[0])
	}
	if p, ok := audio.Path(r.Audio[0].ID); !ok || p == "" {
		t.Error("clip id not accepted")
	}
	if _, ok := audio.Path("../../etc/passwd"); ok {
		t.Error("path traversal accepted")
	}

	if r := tb.Call(context.Background(), "delete_everything", nil); !r.IsError {
		t.Error("a tool outside the allowlist must be refused")
	}
	if r := tb.Call(context.Background(), "generate_speech", json.RawMessage(`{"text":""}`)); !r.IsError {
		t.Errorf("empty text must be an error result: %+v", r)
	}
	// Keep=2: a third clip removes the oldest.
	for i := 0; i < 3; i++ {
		tb.Call(context.Background(), "generate_speech", json.RawMessage(`{"text":"again"}`))
	}
	if entries, _ := os.ReadDir(audio.Dir); len(entries) != 2 {
		t.Errorf("Keep is 2, the store holds %d clips", len(entries))
	}
}

func TestAnthropicCompatibleServer(t *testing.T) {
	var path, key string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		path, key = r.URL.Path, r.Header.Get("x-api-key")
		_, _ = io.WriteString(w, sse(
			`{"type":"content_block_start","index":0,"content_block":{"type":"text"}}`,
			`{"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"hi"}}`,
			`{"type":"message_delta","delta":{"stop_reason":"end_turn"}}`,
		))
	}))
	defer srv.Close()
	req := Request{Messages: []Message{{Role: "user", Blocks: []Block{{Type: "text", Text: "x"}}}}}

	// The address may be written with or without /v1, and a gateway may need no key.
	for _, base := range []string{srv.URL, srv.URL + "/", srv.URL + "/v1", srv.URL + "/anthropic/v1"} {
		p := &Anthropic{BaseURL: base, Model: "m", KeyOptional: true}
		turn, err := p.Stream(context.Background(), req, nil)
		if err != nil || len(turn.Blocks) != 1 || turn.Blocks[0].Text != "hi" {
			t.Fatalf("%s: %v %+v", base, err, turn)
		}
		want := "/v1/messages"
		if strings.HasSuffix(base, "/anthropic/v1") {
			want = "/anthropic/v1/messages"
		}
		if path != want || key != "" {
			t.Errorf("%s: path %q key %q", base, path, key)
		}
	}
	if _, err := (&Anthropic{BaseURL: srv.URL, Model: "m"}).Stream(context.Background(), req, nil); err == nil {
		t.Error("without KeyOptional a missing key must be an error")
	}
	if !IsAnthropicHost("https://api.anthropic.com") || IsAnthropicHost("https://api.minimax.io/anthropic") || IsAnthropicHost("http://127.0.0.1:8080") {
		t.Error("IsAnthropicHost")
	}
}

// spoken is the text the sink received, joined (it logs each streamed piece apart).
func spoken(s *recSink) string {
	var sb strings.Builder
	for _, e := range s.log {
		if t, ok := strings.CutPrefix(e, "text:"); ok {
			sb.WriteString(t)
		} else if t, ok := strings.CutPrefix(e, "title:"); ok {
			sb.WriteString("[title:" + t + "]")
		}
	}
	return sb.String()
}

func TestDemoMirrorsAndRunsTheToolsOnRequest(t *testing.T) {
	tools := &fakeTools{}
	toolsWithSpeech := []ToolDef{{Name: "list_models"}, {Name: "generate_speech"}}
	run := func(text string, needTitle bool, defs []ToolDef) (*recSink, *fakeProvider) {
		sink := &recSink{}
		dp := &recordingDemo{}
		err := Run(context.Background(), Config{Provider: dp, Tools: &defTools{defs: defs, inner: tools}, NeedTitle: needTitle}, hist(text), sink)
		if err != nil {
			t.Fatal(err)
		}
		return sink, &fakeProvider{reqs: dp.reqs}
	}

	// A plain message is mirrored, in one request, and names the chat when asked to.
	sink, fp := run("good morning everyone", true, toolsWithSpeech)
	got := spoken(sink)
	if len(fp.reqs) != 1 || !strings.Contains(got, "> good morning everyone") || !strings.Contains(got, "enoyreve gninrom doog") {
		t.Errorf("mirror: %d requests, %s", len(fp.reqs), got)
	}
	if !strings.Contains(got, "[title:Mirror: good morning everyone]") {
		t.Errorf("the demo names the chat after the first words: %s", got)
	}

	// /speak calls the real tool with those words; the answer after the result says what it said.
	sink, fp = run("/speak hello there", false, toolsWithSpeech)
	got = strings.Join(sink.log, " ") + " | " + spoken(sink)
	if len(fp.reqs) != 2 || len(tools.calls) == 0 || tools.calls[len(tools.calls)-1] != "generate_speech" || !strings.Contains(got, "call:generate_speech") {
		t.Errorf("/speak: %d requests, calls %v, %s", len(fp.reqs), tools.calls, got)
	}
	if !strings.Contains(got, "This is what the tool said") {
		t.Errorf("the answer after a tool result: %s", got)
	}

	// Without the tool offered, /speak is just a message.
	sink, fp = run("/speak hello there", false, []ToolDef{{Name: "list_models"}})
	if len(fp.reqs) != 1 || !strings.Contains(spoken(sink), "You said") {
		t.Errorf("no speech tool: %d requests", len(fp.reqs))
	}

	// A stopped request stops the streaming.
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := (&Demo{Delay: time.Millisecond}).Stream(ctx, Request{Messages: hist("one two three")}, func(string) {}); err == nil {
		t.Error("a cancelled context must stop the demo")
	}
}

// recordingDemo is a Demo that keeps the requests it saw.
type recordingDemo struct {
	Demo
	reqs []Request
}

func (r *recordingDemo) Stream(ctx context.Context, req Request, on func(string)) (Turn, error) {
	r.reqs = append(r.reqs, req)
	return r.Demo.Stream(ctx, req, on)
}

// defTools is a toolbox with its own list of definitions that calls through to inner.
type defTools struct {
	defs  []ToolDef
	inner *fakeTools
}

func (d *defTools) Defs() []ToolDef { return d.defs }
func (d *defTools) Call(ctx context.Context, name string, in json.RawMessage) ToolResult {
	return d.inner.Call(ctx, name, in)
}
