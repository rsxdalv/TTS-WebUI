package react_ui_backend

import (
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
)

const apiKeyForTest = "sk-API-SENTINEL-4d3c2b1a"

// fakeTTSServer answers like the extension's server: a root page that names the
// API, and routes that insist on the key.
func fakeTTSServer(t *testing.T, key string) int {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/" {
			_, _ = io.WriteString(w, `{"info":"OpenAI-compatible Text-to-Speech API with Streaming Support"}`)
			return
		}
		if key != "" && r.Header.Get("Authorization") != "Bearer "+key {
			w.WriteHeader(401)
			return
		}
		switch r.URL.Path {
		case "/v1/audio/models":
			_, _ = io.WriteString(w, `{"models":["chatterbox"]}`)
		case "/v1/audio/voices":
			_, _ = io.WriteString(w, `{"voices":[{"id":"random","name":"Random"}]}`)
		case "/v1/audio/voices/chatterbox":
			_, _ = io.WriteString(w, `{"voices":[{"id":"alice","name":"Alice"}]}`)
		case "/tts_webui/proxy/register":
			_, _ = io.WriteString(w, `[]`)
		case "/v1/audio/speech":
			w.Header().Set("Content-Type", "audio/wav")
			_, _ = w.Write(tinyWav())
		default:
			w.WriteHeader(404)
		}
	}))
	t.Cleanup(srv.Close)
	_, p, _ := net.SplitHostPort(srv.Listener.Addr().String())
	n, _ := strconv.Atoi(p)
	return n
}

func apiFront(t *testing.T, f *fakeCore) string {
	t.Helper()
	core := &Core{}
	core.Set(f.srv.URL, fakeToken)
	h, err := NewHandler(Config{Root: exportFixture(t), Port: testPort, Routes: routes(t, "core-openai-api"), Core: core})
	if err != nil {
		t.Fatal(err)
	}
	front := httptest.NewServer(h)
	t.Cleanup(front.Close)
	return front.URL
}

func TestOpenAIAPIDefaultsAndExposure(t *testing.T) {
	f := newFakeCore(t)
	front := apiFront(t, f)
	body := readAll(t, request(t, "GET", front+"/api/go-data/openai-api", nil, nil))
	// "running" is not asserted: the real API may be listening on the default port.
	for _, want := range []string{`"host":"0.0.0.0"`, `"port":7778`, `"exposed":true`, `"open":true`, `"api_key_set":false`} {
		if !strings.Contains(body, want) {
			t.Errorf("missing %s in %s", want, body)
		}
	}
}

func TestOpenAIAPIKeyGoesInAndNeverOut(t *testing.T) {
	f := newFakeCore(t)
	front := apiFront(t, f)
	resp := request(t, "PUT", front+"/api/go-data/openai-api", strings.NewReader(`{"host":"127.0.0.1","port":7800,"auto_start":true,"api_key":"`+apiKeyForTest+`"}`), jsonHdr)
	body := readAll(t, resp)
	if resp.StatusCode != 200 || strings.Contains(body, apiKeyForTest) {
		t.Fatalf("%d %s", resp.StatusCode, body)
	}
	if !strings.Contains(body, `"api_key_set":true`) || !strings.Contains(body, `"exposed":false`) {
		t.Errorf("view: %s", body)
	}
	saved := strings.Join(f.requests(), "\n")
	for _, want := range []string{"POST /api/config/replace-section", `"namespace":"extension_openai_tts_api"`, `"port":7800`, `"auto_start":true`, apiKeyForTest} {
		if !strings.Contains(saved, want) {
			t.Errorf("the core did not get %s: %s", want, saved)
		}
	}
}

func TestOpenAIAPIOnlyThisMachineChangesThings(t *testing.T) {
	f := newFakeCore(t)
	front := apiFront(t, f)
	remote := map[string]string{"Content-Type": "application/json", "X-Forwarded-For": "192.168.1.9"}
	for _, c := range []struct{ method, path, body string }{
		{"PUT", "/api/go-data/openai-api", `{"port":7801}`},
		{"POST", "/api/go-data/openai-api/activate", `{}`},
		{"POST", "/api/go-data/openai-api/speech", `{"model":"x","input":"hi"}`},
	} {
		if resp := request(t, c.method, front+c.path, strings.NewReader(c.body), remote); resp.StatusCode != 403 {
			t.Errorf("%s %s from another device: %d", c.method, c.path, resp.StatusCode)
		}
	}
	if resp := request(t, "GET", front+"/api/go-data/openai-api", nil, remote); resp.StatusCode != 200 {
		t.Errorf("reading the status is allowed: %d", resp.StatusCode)
	}
	for _, r := range f.requests() {
		if strings.Contains(r, "replace-section") {
			t.Errorf("a refused request reached the core: %s", r)
		}
	}
}

func TestOpenAIAPIRefusesBadSettings(t *testing.T) {
	f := newFakeCore(t)
	front := apiFront(t, f)
	for _, body := range []string{
		`{"host":"evil.example.com"}`, `{"host":"http://10.0.0.1"}`, `{"port":0}`, `{"port":70000}`,
		`{"api_key":""}`, `{"api_key":"a\nb"}`, `{"unknown":1}`,
	} {
		if resp := request(t, "PUT", front+"/api/go-data/openai-api", strings.NewReader(body), jsonHdr); resp.StatusCode != 400 {
			t.Errorf("%s: %d", body, resp.StatusCode)
		}
	}
}

func TestOpenAIAPIRunningServerIsFoundAndCalledWithTheKey(t *testing.T) {
	port := fakeTTSServer(t, apiKeyForTest)
	f := newFakeCore(t)
	f.config = `{"extension_openai_tts_api":{"host":"0.0.0.0","port":` + strconv.Itoa(port) + `,"api_key":"` + apiKeyForTest + `"}}`
	front := apiFront(t, f)
	body := readAll(t, request(t, "GET", front+"/api/go-data/openai-api", nil, nil))
	if !strings.Contains(body, `"running":true`) || !strings.Contains(body, `"open":false`) || strings.Contains(body, apiKeyForTest) {
		t.Fatalf("status: %s", body)
	}
	info := readAll(t, request(t, "GET", front+"/api/go-data/openai-api/backend", nil, nil))
	if !strings.Contains(info, `"chatterbox"`) || strings.Contains(info, apiKeyForTest) {
		t.Errorf("backend: %s", info)
	}
	if v := readAll(t, request(t, "GET", front+"/api/go-data/openai-api/voices?model=chatterbox", nil, nil)); !strings.Contains(v, `"Alice"`) {
		t.Errorf("voices of a model: %s", v)
	}
	if resp := request(t, "GET", front+"/api/go-data/openai-api/voices", nil, nil); resp.StatusCode != 400 {
		t.Errorf("voices without a model: %d", resp.StatusCode)
	}
	resp := request(t, "POST", front+"/api/go-data/openai-api/speech", strings.NewReader(`{"model":"chatterbox","input":"hi"}`), jsonHdr)
	audio := readAll(t, resp)
	if resp.StatusCode != 200 || !strings.HasPrefix(audio, "RIFF") || strings.Contains(audio, apiKeyForTest) {
		t.Errorf("speech: %d %q", resp.StatusCode, audio[:min(len(audio), 12)])
	}
}

func TestOpenAIAPINotRunningIs409(t *testing.T) {
	f := newFakeCore(t)
	f.config = `{"extension_openai_tts_api":{"host":"127.0.0.1","port":1}}`
	front := apiFront(t, f)
	for _, p := range []struct{ method, path, body string }{
		{"GET", "/api/go-data/openai-api/backend", ""},
		{"POST", "/api/go-data/openai-api/speech", `{"model":"x","input":"hi"}`},
	} {
		if resp := request(t, p.method, front+p.path, strings.NewReader(p.body), jsonHdr); resp.StatusCode != 409 {
			t.Errorf("%s %s: %d", p.method, p.path, resp.StatusCode)
		}
	}
}
