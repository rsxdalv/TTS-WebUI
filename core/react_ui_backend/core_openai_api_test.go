package react_ui_backend

import (
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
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
	front, _ := apiFrontRoot(t, f)
	return front
}

func apiFrontRoot(t *testing.T, f *fakeCore) (front, root string) {
	t.Helper()
	core := &Core{}
	core.Set(f.srv.URL, fakeToken)
	root = exportFixture(t)
	h, err := NewHandler(Config{Root: root, Port: testPort, Routes: routes(t, "core-openai-api"), Core: core})
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)
	return srv.URL, root
}

func TestOpenAIAPIDefaultsAndExposure(t *testing.T) {
	f := newFakeCore(t)
	front := apiFront(t, f)
	body := readAll(t, request(t, "GET", front+"/api/go-data/openai-api", nil, nil))
	// "running" is not asserted: the real API may be listening on the default port.
	for _, want := range []string{`"host":"0.0.0.0"`, `"port":7778`, `"exposed":true`, `"limited":true`, `"api_key_set":false`} {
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
	if !strings.Contains(body, `"running":true`) || !strings.Contains(body, `"limited":false`) || strings.Contains(body, apiKeyForTest) {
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

func TestOpenAIAPIPresetsKeepTheFileShapeAndNeedThisMachine(t *testing.T) {
	f := newFakeCore(t)
	front, root := apiFrontRoot(t, f)
	file := filepath.Join(root, "data", "api", "presets", "global.json")
	if b := readAll(t, request(t, "GET", front+"/api/go-data/openai-api/presets", nil, nil)); !strings.Contains(b, `"global_preset":{}`) {
		t.Fatalf("no file yet: %s", b)
	}
	good := `{"_version":"1.0.0","global_preset":{"af_heart":{"model":"kokoro"}}}`
	resp := request(t, "PUT", front+"/api/go-data/openai-api/presets", strings.NewReader(good), jsonHdr)
	if body := readAll(t, resp); resp.StatusCode != 200 || !strings.Contains(body, `"saved":true`) || !strings.Contains(body, `"reloaded":false`) {
		t.Fatalf("save: %d %s", resp.StatusCode, body)
	}
	saved, err := os.ReadFile(file)
	if err != nil || !strings.Contains(string(saved), "\n    \"global_preset\"") {
		t.Fatalf("file: %v %q", err, saved)
	}
	if b := readAll(t, request(t, "GET", front+"/api/go-data/openai-api/presets", nil, nil)); !strings.Contains(b, "af_heart") {
		t.Errorf("read back: %s", b)
	}
	for _, bad := range []string{`{}`, `[]`, `{"global_preset":{}}`, `{"_version":"0.0.0","global_preset":{}}`, `{"_version":"1.0.0","global_preset":[]}`, `not json`} {
		if resp := request(t, "PUT", front+"/api/go-data/openai-api/presets", strings.NewReader(bad), jsonHdr); resp.StatusCode != 400 {
			t.Errorf("%s: %d", bad, resp.StatusCode)
		}
	}
	remote := map[string]string{"Content-Type": "application/json", "X-Forwarded-For": "192.168.1.9"}
	if resp := request(t, "PUT", front+"/api/go-data/openai-api/presets", strings.NewReader(`{"_version":"1.0.0","global_preset":{}}`), remote); resp.StatusCode != 403 {
		t.Errorf("from another device: %d", resp.StatusCode)
	}
	if again, _ := os.ReadFile(file); string(again) != string(saved) {
		t.Errorf("a refused save changed the file: %q", again)
	}
}

func TestOpenAIAPIChatterboxVoicesAreWavFiles(t *testing.T) {
	f := newFakeCore(t)
	front, root := apiFrontRoot(t, f)
	if b := readAll(t, request(t, "GET", front+"/api/go-data/openai-api/chatterbox-voices", nil, nil)); strings.TrimSpace(b) != "[]" {
		t.Fatalf("no folder: %s", b)
	}
	dir := filepath.Join(root, "voices", "chatterbox")
	if err := os.MkdirAll(filepath.Join(dir, "sub.wav"), 0o755); err != nil {
		t.Fatal(err)
	}
	for _, n := range []string{"B.wav", "a.WAV", "notes.txt"} {
		if err := os.WriteFile(filepath.Join(dir, n), []byte("x"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	if b := readAll(t, request(t, "GET", front+"/api/go-data/openai-api/chatterbox-voices", nil, nil)); strings.TrimSpace(b) != `["B.wav","a.WAV"]` {
		t.Errorf("voices: %s", b)
	}
}

func TestOpenAIAPIStartStopRestartGoThroughTheControlAPI(t *testing.T) {
	f := newFakeCore(t)
	front := apiFront(t, f)
	for _, op := range []string{"activate", "stop", "restart"} {
		resp := request(t, "POST", front+"/api/go-data/openai-api/"+op, strings.NewReader(`{}`), jsonHdr)
		if body := readAll(t, resp); resp.StatusCode != 200 || !strings.Contains(body, `"port":7778`) {
			t.Fatalf("%s: %d %s", op, resp.StatusCode, body)
		}
		remote := map[string]string{"Content-Type": "application/json", "X-Forwarded-For": "192.168.1.9"}
		if resp := request(t, "POST", front+"/api/go-data/openai-api/"+op, strings.NewReader(`{}`), remote); resp.StatusCode != 403 {
			t.Errorf("%s from another device: %d", op, resp.StatusCode)
		}
	}
	seen := strings.Join(f.requests(), " | ")
	for _, want := range []string{"POST /api/openai-api/start", "POST /api/openai-api/stop", "POST /api/openai-api/restart"} {
		if !strings.Contains(seen, want) {
			t.Errorf("the core did not get %q: %s", want, seen)
		}
	}
}

func TestOpenAIAPIStartThatCannotListenIs409WithTheReason(t *testing.T) {
	ctl := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api/openai-api/start" {
			w.WriteHeader(409)
			_, _ = io.WriteString(w, `{"error":"cannot listen on port 7778: in use"}`)
			return
		}
		_, _ = io.WriteString(w, `{}`)
	}))
	defer ctl.Close()
	core := &Core{}
	core.Set(ctl.URL, fakeToken)
	h, err := NewHandler(Config{Root: exportFixture(t), Port: testPort, Routes: routes(t, "core-openai-api"), Core: core})
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(h)
	defer srv.Close()
	resp := request(t, "POST", srv.URL+"/api/go-data/openai-api/activate", strings.NewReader(`{}`), jsonHdr)
	if body := readAll(t, resp); resp.StatusCode != 409 || !strings.Contains(body, "in use") {
		t.Errorf("%d %s", resp.StatusCode, body)
	}
}
