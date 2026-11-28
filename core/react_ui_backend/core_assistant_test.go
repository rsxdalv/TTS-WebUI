package react_ui_backend

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"testing"
)

const llmKeyForTest = "sk-LLM-SENTINEL-9f8e7d6c"

func assistantFront(t *testing.T, f *fakeCore) string {
	t.Helper()
	front, _ := assistantFrontRoot(t, f)
	return front
}

// assistantFrontRoot also returns the install root, to look at what was saved in outputs/.
func assistantFrontRoot(t *testing.T, f *fakeCore) (front, root string) {
	t.Helper()
	core := &Core{}
	core.Set(f.srv.URL, fakeToken)
	root = exportFixture(t)
	h, err := NewHandler(Config{Root: root, Port: testPort, Routes: routes(t, "core-assistant"), Core: core})
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)
	return srv.URL, root
}

// scriptedLLM answers the first request with a generate_speech call and the next with text.
func scriptedLLM(t *testing.T) *httptest.Server {
	t.Helper()
	var mu sync.Mutex
	n := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.Copy(io.Discard, r.Body)
		mu.Lock()
		n++
		call := n
		mu.Unlock()
		w.Header().Set("Content-Type", "text/event-stream")
		if call == 1 {
			_, _ = io.WriteString(w, "data: "+`{"choices":[{"delta":{"tool_calls":[{"index":0,"id":"c1","function":{"name":"generate_speech","arguments":"{\"text\":\"save me please\",\"model\":\"kokoro\"}"}}]},"finish_reason":"tool_calls"}]}`+"\n\n")
		} else {
			_, _ = io.WriteString(w, "data: "+`{"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}`+"\n\ndata: [DONE]\n\n")
		}
	}))
	t.Cleanup(srv.Close)
	return srv
}

func assistantConfigWith(llm *httptest.Server, ttsPort int, extra string) string {
	return `{"extension_openai_tts_api":{"host":"127.0.0.1","port":` + strconv.Itoa(ttsPort) + `},` +
		`"assistant":{"provider":"openai","openai_base_url":"` + llm.URL + `/v1","openai_model":"m"` + extra + `}}`
}

const oneUserMessage = `{"messages":[{"id":"u1","role":"user","parts":[{"type":"text","text":"say it"}]}]}`

// clipsInOutputs lists the History folders under <root>/outputs.
func clipsInOutputs(t *testing.T, root string) []string {
	t.Helper()
	entries, _ := os.ReadDir(filepath.Join(root, "outputs"))
	var out []string
	for _, e := range entries {
		if e.IsDir() && !strings.HasPrefix(e.Name(), ".") && strings.Contains(e.Name(), "__assistant__") {
			out = append(out, e.Name())
		}
	}
	return out
}

func TestAssistantSavesClipsToHistoryOnlyWhenAsked(t *testing.T) {
	llm := scriptedLLM(t)
	f := newFakeCore(t)
	f.config = assistantConfigWith(llm, fakeTTSServer(t, ""), "")
	front, root := assistantFrontRoot(t, f)

	// Off by default: the clip is in the chat's store, not in the History.
	resp := request(t, "POST", front+"/api/go-data/assistant/chat", strings.NewReader(oneUserMessage), jsonHdr)
	stream := readAll(t, resp)
	if strings.Contains(stream, `"history"`) || len(clipsInOutputs(t, root)) != 0 {
		t.Fatalf("saved without being asked:\n%s", stream)
	}

	// The per-clip button: the audio comes from the store, the words from the request.
	var id string
	for _, line := range strings.Split(stream, "\n") {
		if i := strings.Index(line, "/api/go-data/assistant/audio/"); i >= 0 && strings.Contains(line, "tool-output-available") {
			id = line[i+len("/api/go-data/assistant/audio/"):]
			id = id[:strings.Index(id, `"`)]
		}
	}
	if id == "" {
		t.Fatalf("no clip in the stream:\n%s", stream)
	}
	save := front + "/api/go-data/assistant/audio/" + id + "/save"
	if r := request(t, "POST", save, strings.NewReader(`{"text":""}`), jsonHdr); r.StatusCode != 400 {
		t.Errorf("empty text: %d", r.StatusCode)
	}
	if r := request(t, "POST", front+"/api/go-data/assistant/audio/..%2fx/save", strings.NewReader(`{"text":"x"}`), jsonHdr); r.StatusCode != 404 {
		t.Errorf("bad id: %d", r.StatusCode)
	}
	if r := request(t, "POST", save, strings.NewReader(`{"text":"x"}`), map[string]string{"Content-Type": "application/json", "X-Forwarded-For": "10.0.0.2"}); r.StatusCode != 403 {
		t.Errorf("another device: %d", r.StatusCode)
	}
	r := request(t, "POST", save, strings.NewReader(`{"text":"save me please","model":"kokoro"}`), jsonHdr)
	body := readAll(t, r)
	if r.StatusCode != 200 || !strings.Contains(body, `"folder":"outputs/`) {
		t.Fatalf("%d %s", r.StatusCode, body)
	}
	folders := clipsInOutputs(t, root)
	if len(folders) != 1 {
		t.Fatalf("History folders = %v", folders)
	}
	for _, ext := range []string{".wav", ".json", ".png"} {
		if _, err := os.Stat(filepath.Join(root, "outputs", folders[0], folders[0]+ext)); err != nil {
			t.Errorf("missing %s: %v", ext, err)
		}
	}
	meta, _ := os.ReadFile(filepath.Join(root, "outputs", folders[0], folders[0]+".json"))
	for _, want := range []string{`"text": "save me please"`, `"model": "kokoro"`, `"date"`, `"hash"`} {
		if !strings.Contains(string(meta), want) {
			t.Errorf("metadata lacks %s: %s", want, meta)
		}
	}
}

func TestAssistantSavesEveryClipWhenTheSettingIsOn(t *testing.T) {
	llm := scriptedLLM(t)
	f := newFakeCore(t)
	f.config = assistantConfigWith(llm, fakeTTSServer(t, ""), `,"save_to_history":true`)
	front, root := assistantFrontRoot(t, f)
	if got := readAll(t, request(t, "GET", front+"/api/go-data/assistant/settings", nil, nil)); !strings.Contains(got, `"save_to_history":true`) {
		t.Errorf("settings view: %s", got)
	}
	stream := readAll(t, request(t, "POST", front+"/api/go-data/assistant/chat", strings.NewReader(oneUserMessage), jsonHdr))
	if !strings.Contains(stream, `"history":"outputs/`) || !strings.Contains(stream, "saved to the Outputs history") {
		t.Errorf("the clip must report its History folder:\n%s", stream)
	}
	if n := len(clipsInOutputs(t, root)); n != 1 {
		t.Errorf("History folders = %d", n)
	}
}

func TestAssistantKeysGoInAndNeverOut(t *testing.T) {
	f := newFakeCore(t)
	front := assistantFront(t, f)
	resp := request(t, "PUT", front+"/api/go-data/assistant/settings",
		strings.NewReader(`{"provider":"anthropic","anthropic_api_key":"`+llmKeyForTest+`","max_steps":5}`), jsonHdr)
	body := readAll(t, resp)
	if resp.StatusCode != 200 || strings.Contains(body, llmKeyForTest) {
		t.Fatalf("%d %s", resp.StatusCode, body)
	}
	if !strings.Contains(body, `"anthropic_key_set":true`) || !strings.Contains(body, `"ready":true`) || !strings.Contains(body, `"max_steps":5`) {
		t.Errorf("view: %s", body)
	}
	saved := strings.Join(f.requests(), "\n")
	for _, want := range []string{"POST /api/config/replace-section", `"namespace":"assistant"`, llmKeyForTest} {
		if !strings.Contains(saved, want) {
			t.Errorf("the core did not get %s: %s", want, saved)
		}
	}
	// Reading back, and removing the key.
	f.config = `{"assistant":{"anthropic_api_key":"` + llmKeyForTest + `"}}`
	if got := readAll(t, request(t, "GET", front+"/api/go-data/assistant/settings", nil, nil)); strings.Contains(got, llmKeyForTest) {
		t.Errorf("a GET carried the key: %s", got)
	}
}

func TestAssistantRefusesBadSettingsAndOtherDevices(t *testing.T) {
	f := newFakeCore(t)
	front := assistantFront(t, f)
	for _, body := range []string{
		`{"provider":"gemini"}`, `{"openai_base_url":"ftp://x"}`, `{"openai_base_url":"http://u:p@host/v1"}`,
		`{"max_steps":0}`, `{"max_steps":99}`, `{"anthropic_api_key":""}`, `{"anthropic_api_key":"a\nb"}`, `{"unknown":1}`,
	} {
		if resp := request(t, "PUT", front+"/api/go-data/assistant/settings", strings.NewReader(body), jsonHdr); resp.StatusCode != 400 {
			t.Errorf("%s: %d", body, resp.StatusCode)
		}
	}
	remote := map[string]string{"Content-Type": "application/json", "X-Forwarded-For": "192.168.1.9"}
	for _, c := range []struct{ method, path, body string }{
		{"GET", "/api/go-data/assistant/settings", ``},
		{"PUT", "/api/go-data/assistant/settings", `{"max_steps":3}`},
		{"POST", "/api/go-data/assistant/chat", `{"messages":[]}`},
		{"GET", "/api/go-data/assistant/audio/0123456789abcdef.wav", ``},
	} {
		if resp := request(t, c.method, front+c.path, strings.NewReader(c.body), remote); resp.StatusCode != 403 {
			t.Errorf("%s %s from another device: %d", c.method, c.path, resp.StatusCode)
		}
	}
	for _, r := range f.requests() {
		if strings.Contains(r, "replace-section") {
			t.Errorf("a refused request reached the core: %s", r)
		}
	}
	if resp := request(t, "GET", front+"/api/go-data/assistant/audio/..%2f..%2fconfig.json", nil, nil); resp.StatusCode != 404 {
		t.Errorf("audio path traversal: %d", resp.StatusCode)
	}
}

func TestAssistantChatNeedsASetup(t *testing.T) {
	f := newFakeCore(t)
	front := assistantFront(t, f)
	resp := request(t, "POST", front+"/api/go-data/assistant/chat",
		strings.NewReader(`{"messages":[{"role":"user","parts":[{"type":"text","text":"hi"}]}]}`), jsonHdr)
	body := readAll(t, resp)
	if resp.StatusCode != 400 || !strings.Contains(body, "no model is set for the OpenAI-compatible endpoint") || !strings.Contains(body, "section Assistant") {
		t.Errorf("%d %s", resp.StatusCode, body)
	}
}

// The whole chain: a scripted OpenAI-compatible LLM asks for generate_speech, the
// route runs it through the MCP server against the fake TTS API, and the browser
// stream carries the tool call, the clip and the final text, while the model only
// ever reads a note about the clip.
func TestAssistantChatRunsTheToolLoop(t *testing.T) {
	var mu sync.Mutex
	var llmBodies []string
	llm := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		mu.Lock()
		llmBodies = append(llmBodies, string(b))
		n := len(llmBodies)
		mu.Unlock()
		if r.Header.Get("Authorization") != "Bearer "+llmKeyForTest {
			w.WriteHeader(401)
			return
		}
		w.Header().Set("Content-Type", "text/event-stream")
		if n == 1 {
			_, _ = io.WriteString(w, "data: "+`{"choices":[{"delta":{"tool_calls":[{"index":0,"id":"c1","function":{"name":"generate_speech","arguments":"{\"text\":\"hello there\"}"}}]},"finish_reason":"tool_calls"}]}`+"\n\n")
		} else {
			_, _ = io.WriteString(w, "data: "+`{"choices":[{"delta":{"content":"All done."},"finish_reason":"stop"}]}`+"\n\ndata: [DONE]\n\n")
		}
	}))
	defer llm.Close()

	ttsPort := fakeTTSServer(t, "")
	f := newFakeCore(t)
	f.config = `{"extension_openai_tts_api":{"host":"127.0.0.1","port":` + strconv.Itoa(ttsPort) + `},` +
		`"assistant":{"provider":"openai","openai_base_url":"` + llm.URL + `/v1","openai_model":"m","openai_api_key":"` + llmKeyForTest + `"}}`
	front := assistantFront(t, f)

	resp := request(t, "POST", front+"/api/go-data/assistant/chat",
		strings.NewReader(`{"id":"x","trigger":"submit-message","messages":[{"id":"u1","role":"user","parts":[{"type":"text","text":"say hello there"}]}]}`), jsonHdr)
	stream := readAll(t, resp)
	if resp.StatusCode != 200 || resp.Header.Get("x-vercel-ai-ui-message-stream") != "v1" {
		t.Fatalf("%d %v\n%s", resp.StatusCode, resp.Header, stream)
	}
	for _, want := range []string{`"type":"start"`, `"type":"tool-input-available"`, `"toolName":"generate_speech"`,
		`"type":"tool-output-available"`, `/api/go-data/assistant/audio/`, `"type":"text-delta"`, `All done.`, `"type":"finish"`, "data: [DONE]"} {
		if !strings.Contains(stream, want) {
			t.Errorf("stream lacks %s:\n%s", want, stream)
		}
	}
	if strings.Contains(stream, llmKeyForTest) {
		t.Error("the key reached the browser")
	}

	mu.Lock()
	defer mu.Unlock()
	if len(llmBodies) != 2 {
		t.Fatalf("the LLM was called %d times", len(llmBodies))
	}
	if !strings.Contains(llmBodies[1], `"role":"tool"`) || !strings.Contains(llmBodies[1], "audio clip") || strings.Contains(llmBodies[1], "UklG") {
		t.Errorf("the second request must carry a note about the clip and no audio: %s", llmBodies[1])
	}

	// The clip is served, and only as a clip id.
	var url string
	for _, line := range strings.Split(stream, "\n") {
		if strings.Contains(line, `"tool-output-available"`) {
			var ev struct {
				Output struct {
					Audio []struct{ URL string } `json:"audio"`
				} `json:"output"`
			}
			_ = json.Unmarshal([]byte(strings.TrimPrefix(line, "data: ")), &ev)
			if len(ev.Output.Audio) == 1 {
				url = ev.Output.Audio[0].URL
			}
		}
	}
	if url == "" {
		t.Fatal("no clip in the tool output")
	}
	clip := request(t, "GET", front+url, nil, nil)
	data, _ := io.ReadAll(clip.Body)
	if clip.StatusCode != 200 || clip.Header.Get("Content-Type") != "audio/wav" || len(data) < 12 || string(data[:4]) != "RIFF" {
		t.Errorf("clip: %d %s %d bytes", clip.StatusCode, clip.Header.Get("Content-Type"), len(data))
	}
}

// OpenAI-compatible is the default API type, and the connection test works before
// a model is chosen (it is how the model list is found).
func TestAssistantDefaultsToOpenAICompatibleAndTestsBeforeAModelIsSet(t *testing.T) {
	models := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/models" {
			w.WriteHeader(404)
			return
		}
		_, _ = io.WriteString(w, `{"data":[{"id":"zeta"},{"id":"alpha"}]}`)
	}))
	defer models.Close()
	f := newFakeCore(t)
	front := assistantFront(t, f)
	got := readAll(t, request(t, "GET", front+"/api/go-data/assistant/settings", nil, nil))
	for _, want := range []string{`"provider":"openai"`, `"anthropic_base_url":"https://api.anthropic.com"`, `"ready":false`, "no model is set"} {
		if !strings.Contains(got, want) {
			t.Errorf("default settings lack %s: %s", want, got)
		}
	}
	f.config = `{"assistant":{"openai_base_url":"` + models.URL + `/v1"}}`
	r := request(t, "POST", front+"/api/go-data/assistant/test", strings.NewReader(`{}`), jsonHdr)
	body := readAll(t, r)
	if r.StatusCode != 200 || !strings.Contains(body, `"models":["alpha","zeta"]`) {
		t.Errorf("test without a model: %d %s", r.StatusCode, body)
	}
}

// An Anthropic-compatible endpoint has its own address; only the real Anthropic
// API insists on a key.
func TestAssistantAnthropicCompatibleEndpoint(t *testing.T) {
	f := newFakeCore(t)
	front := assistantFront(t, f)
	view := func(config string) string {
		f.config = config
		return readAll(t, request(t, "GET", front+"/api/go-data/assistant/settings", nil, nil))
	}
	if got := view(`{"assistant":{"provider":"anthropic"}}`); !strings.Contains(got, `"ready":false`) || !strings.Contains(got, "no Anthropic API key is set") {
		t.Errorf("the real Anthropic API needs a key: %s", got)
	}
	if got := view(`{"assistant":{"provider":"anthropic","anthropic_base_url":"https://gateway.example.com/anthropic"}}`); !strings.Contains(got, `"ready":true`) {
		t.Errorf("another Anthropic-compatible server may go without a key: %s", got)
	}
	for _, body := range []string{`{"anthropic_base_url":"ftp://x"}`, `{"anthropic_base_url":"http://u:p@host"}`} {
		if r := request(t, "PUT", front+"/api/go-data/assistant/settings", strings.NewReader(body), jsonHdr); r.StatusCode != 400 {
			t.Errorf("%s: %d", body, r.StatusCode)
		}
	}
	r := request(t, "PUT", front+"/api/go-data/assistant/settings", strings.NewReader(`{"provider":"anthropic","anthropic_base_url":"https://gateway.example.com/anthropic/"}`), jsonHdr)
	if saved := strings.Join(f.requests(), "\n"); r.StatusCode != 200 || !strings.Contains(saved, `"anthropic_base_url":"https://gateway.example.com/anthropic"`) {
		t.Errorf("save: %d %s", r.StatusCode, saved)
	}
}

// The model names a chat inside its first answer: one request to the LLM, the title
// arrives as a data part, and the tool and the instruction exist only when the
// setting is on and the page says it is the first message.
func TestAssistantModelWritesTheTitleInItsFirstAnswer(t *testing.T) {
	var mu sync.Mutex
	var bodies []string
	llm := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		mu.Lock()
		bodies = append(bodies, string(b))
		mu.Unlock()
		w.Header().Set("Content-Type", "text/event-stream")
		_, _ = io.WriteString(w, "data: "+`{"choices":[{"delta":{"content":"Hello there."}}]}`+"\n\n")
		_, _ = io.WriteString(w, "data: "+`{"choices":[{"delta":{"tool_calls":[{"index":0,"id":"t1","function":{"name":"set_chat_title","arguments":"{\"title\":\"Friendly greeting.\"}"}}]},"finish_reason":"tool_calls"}]}`+"\n\n")
		_, _ = io.WriteString(w, "data: [DONE]\n\n")
	}))
	defer llm.Close()
	tts := fakeTTSServer(t, "")
	chat := func(settingOn bool, body string) (stream string, sent []string) {
		mu.Lock()
		bodies = nil
		mu.Unlock()
		extra := ""
		if settingOn {
			extra = `,"ai_titles":true`
		}
		f := newFakeCore(t)
		f.config = assistantConfigWith(llm, tts, extra)
		front := assistantFront(t, f)
		stream = readAll(t, request(t, "POST", front+"/api/go-data/assistant/chat", strings.NewReader(body), jsonHdr))
		mu.Lock()
		defer mu.Unlock()
		return stream, append([]string(nil), bodies...)
	}
	msg := `"messages":[{"id":"u","role":"user","parts":[{"type":"text","text":"say hello"}]}]`

	stream, sent := chat(true, `{`+msg+`,"need_title":true}`)
	if len(sent) != 1 {
		t.Fatalf("naming the chat must not cost a request: %d requests", len(sent))
	}
	if !strings.Contains(sent[0], "set_chat_title") || !strings.Contains(sent[0], "first message of a new chat") {
		t.Errorf("the first request must offer the tool and carry the instruction: %s", sent[0])
	}
	if !strings.Contains(stream, `"type":"data-title"`) || !strings.Contains(stream, `"title":"Friendly greeting"`) {
		t.Errorf("the stream must carry the cleaned title:\n%s", stream)
	}
	if strings.Contains(stream, "tool-input-available") {
		t.Errorf("the title call is not a tool card:\n%s", stream)
	}

	for name, c := range map[string]struct {
		on   bool
		body string
	}{
		"setting off":        {false, `{` + msg + `,"need_title":true}`},
		"not the first turn": {true, `{` + msg + `}`},
	} {
		stream, sent := chat(c.on, c.body)
		if len(sent) != 1 || strings.Contains(sent[0], "set_chat_title") || strings.Contains(sent[0], "first message of a new chat") {
			t.Errorf("%s: the tool must not be offered: %v", name, sent)
		}
		if strings.Contains(stream, "data-title") {
			t.Errorf("%s: a title came back:\n%s", name, stream)
		}
	}
}

func TestAssistantTitleSettingGoesInAndShows(t *testing.T) {
	f := newFakeCore(t)
	front := assistantFront(t, f)
	if got := readAll(t, request(t, "GET", front+"/api/go-data/assistant/settings", nil, nil)); !strings.Contains(got, `"ai_titles":false`) {
		t.Errorf("off by default: %s", got)
	}
	r := request(t, "PUT", front+"/api/go-data/assistant/settings", strings.NewReader(`{"ai_titles":true}`), jsonHdr)
	if saved := strings.Join(f.requests(), " "); r.StatusCode != 200 || !strings.Contains(saved, `"ai_titles":true`) {
		t.Errorf("save: %d %s", r.StatusCode, saved)
	}
}

// The demo API type is a mirror that needs no model, key or network: the chat runs
// end to end with it, names the chat when asked, and calls the speech tool on /speak.
func TestAssistantDemoMirrorNeedsNothingAndRunsTheChat(t *testing.T) {
	f := newFakeCore(t)
	f.config = `{"extension_openai_tts_api":{"host":"127.0.0.1","port":` + strconv.Itoa(fakeTTSServer(t, "")) + `},"assistant":{"provider":"demo","ai_titles":true}}`
	front := assistantFront(t, f)
	if got := readAll(t, request(t, "GET", front+"/api/go-data/assistant/settings", nil, nil)); !strings.Contains(got, `"provider":"demo"`) || !strings.Contains(got, `"ready":true`) {
		t.Errorf("demo is ready without a key or a model: %s", got)
	}
	chat := func(text string) string {
		body := `{"need_title":true,"messages":[{"id":"u","role":"user","parts":[{"type":"text","text":"` + text + `"}]}]}`
		return readAll(t, request(t, "POST", front+"/api/go-data/assistant/chat", strings.NewReader(body), jsonHdr))
	}
	mirror := chat("hello mirror")
	if !strings.Contains(streamedText(mirror), "You said") || !strings.Contains(mirror, `"title":"Mirror: hello mirror"`) || strings.Contains(mirror, "tool-input-available") {
		t.Errorf("mirror:\n%s", mirror)
	}
	speak := chat("/speak hello there")
	if !strings.Contains(speak, `"toolName":"generate_speech"`) || !strings.Contains(speak, "/api/go-data/assistant/audio/") || !strings.Contains(streamedText(speak), "This is what the tool said") {
		t.Errorf("/speak:\n%s", speak)
	}
	if r := request(t, "PUT", front+"/api/go-data/assistant/settings", strings.NewReader(`{"provider":"mirror"}`), jsonHdr); r.StatusCode != 400 {
		t.Errorf("an unknown API type must be refused: %d", r.StatusCode)
	}
}

// streamedText is the answer text of an AI SDK stream: its text-delta pieces joined.
func streamedText(stream string) string {
	var sb strings.Builder
	for _, line := range strings.Split(stream, "\n") {
		var ev struct {
			Type  string `json:"type"`
			Delta string `json:"delta"`
		}
		if json.Unmarshal([]byte(strings.TrimPrefix(line, "data: ")), &ev) == nil && ev.Type == "text-delta" {
			sb.WriteString(ev.Delta)
		}
	}
	return sb.String()
}
