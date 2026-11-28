package react_ui_backend

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync"
	"testing"
)

const llmKeyForTest = "sk-LLM-SENTINEL-9f8e7d6c"

func assistantFront(t *testing.T, f *fakeCore) string {
	t.Helper()
	core := &Core{}
	core.Set(f.srv.URL, fakeToken)
	h, err := NewHandler(Config{Root: exportFixture(t), Port: testPort, Routes: routes(t, "core-assistant"), Core: core})
	if err != nil {
		t.Fatal(err)
	}
	front := httptest.NewServer(h)
	t.Cleanup(front.Close)
	return front.URL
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
	if resp.StatusCode != 400 || !strings.Contains(body, "Anthropic API key") || !strings.Contains(body, "Settings tab") {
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
