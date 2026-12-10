package react_ui_backend

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	sdk "github.com/modelcontextprotocol/go-sdk/mcp"

	"github.com/rsxdalv/TTS-WebUI/core/internal/mcp"
)

// mcpCore is a control API with a config that keeps what is saved to it, and an audio.cpp that
// has one speech model and one speech-to-text model installed. No engine runs.
type mcpCore struct {
	mu     sync.Mutex
	config map[string]json.RawMessage
	srv    *httptest.Server
	runs   int
}

func newMCPCore(t *testing.T) *mcpCore {
	t.Helper()
	c := &mcpCore{config: map[string]json.RawMessage{}}
	c.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get(coreTokenHeader) != fakeToken {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		c.mu.Lock()
		defer c.mu.Unlock()
		switch r.URL.Path {
		case "/api/config":
			_ = json.NewEncoder(w).Encode(c.config)
		case "/api/config/replace-section":
			var in struct {
				Namespace string                     `json:"namespace"`
				Values    map[string]json.RawMessage `json:"values"`
			}
			_ = json.NewDecoder(r.Body).Decode(&in)
			raw, _ := json.Marshal(in.Values)
			c.config[in.Namespace] = raw
			_, _ = io.WriteString(w, `"ok"`)
		case "/api/audiocpp/status":
			_, _ = io.WriteString(w, `{"ready":true,"models":[
				{"id":"kokoro","name":"Kokoro","installed":true,"task":"tts","family":"kokoro","voices":["af_heart"]},
				{"id":"whisper","name":"Whisper","installed":true,"task":"asr","family":"whisper"}]}`)
		case "/api/audiocpp/speech":
			c.runs++
			wav := append([]byte("RIFF\x24\x00\x00\x00WAVEfmt "), make([]byte, 24)...)
			_ = json.NewEncoder(w).Encode(map[string]any{"audio": base64.StdEncoding.EncodeToString(wav), "seconds": 1.0, "model": "kokoro"})
		default:
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(c.srv.Close)
	return c
}

func (c *mcpCore) saved() string {
	c.mu.Lock()
	defer c.mu.Unlock()
	b, _ := json.Marshal(c.config)
	return string(b)
}

func (c *mcpCore) setSection(t *testing.T, v any) {
	t.Helper()
	b, _ := json.Marshal(v)
	c.mu.Lock()
	c.config[mcpSection] = b
	c.mu.Unlock()
}

func freePort(t *testing.T) int {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer ln.Close()
	return ln.Addr().(*net.TCPAddr).Port
}

type mcpFixture struct {
	t     *testing.T
	core  *mcpCore
	c     *Core
	front string
	port  int
}

func newMCPFixture(t *testing.T) *mcpFixture {
	t.Helper()
	fc := newMCPCore(t)
	core := &Core{}
	core.Set(fc.srv.URL, fakeToken)
	h, err := NewHandler(Config{Root: exportFixture(t), Port: testPort, Routes: routes(t, "core-mcp-server"), Core: core})
	if err != nil {
		t.Fatal(err)
	}
	front := httptest.NewServer(h)
	t.Cleanup(front.Close)
	t.Cleanup(func() { mcpRunnerOf(core).stop() })
	return &mcpFixture{t: t, core: fc, c: core, front: front.URL, port: freePort(t)}
}

func (f *mcpFixture) call(method, path string, body any, hdr map[string]string) (int, map[string]any) {
	f.t.Helper()
	var rd io.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		rd = bytes.NewReader(b)
	}
	req, _ := http.NewRequest(method, f.front+"/api/go-data/mcp-server"+path, rd)
	req.Host = "127.0.0.1:" + strconv.Itoa(testPort) // what the front door expects
	if method != http.MethodGet {
		req.Header.Set("Content-Type", "application/json")
	}
	for k, v := range hdr {
		req.Header.Set(k, v)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		f.t.Fatal(err)
	}
	defer resp.Body.Close()
	var out map[string]any
	data, _ := io.ReadAll(resp.Body)
	_ = json.Unmarshal(data, &out)
	return resp.StatusCode, out
}

// newToken asks for a token and returns it.
func (f *mcpFixture) newToken() string {
	f.t.Helper()
	code, out := f.call(http.MethodPost, "/token", map[string]any{}, nil)
	tok, _ := out["token"].(string)
	if code != 200 || tok == "" {
		f.t.Fatalf("token: %d %v", code, out)
	}
	return tok
}

func (f *mcpFixture) endpoint() string { return "http://127.0.0.1:" + strconv.Itoa(f.port) + "/mcp" }

func (f *mcpFixture) start() {
	f.t.Helper()
	if code, out := f.call(http.MethodPut, "", map[string]any{"port": f.port}, nil); code != 200 {
		f.t.Fatalf("put: %d %v", code, out)
	}
	if code, out := f.call(http.MethodPost, "/activate", map[string]any{}, nil); code != 200 || out["running"] != true {
		f.t.Fatalf("activate: %d %v", code, out)
	}
}

type bearerRT struct{ token string }

func (b bearerRT) RoundTrip(r *http.Request) (*http.Response, error) {
	r = r.Clone(r.Context())
	r.Header.Set("Authorization", "Bearer "+b.token)
	return http.DefaultTransport.RoundTrip(r)
}

func (f *mcpFixture) client(token string) (*sdk.ClientSession, error) {
	return sdk.NewClient(&sdk.Implementation{Name: "t"}, nil).Connect(context.Background(), &sdk.StreamableClientTransport{
		Endpoint: f.endpoint(), HTTPClient: &http.Client{Transport: bearerRT{token}},
	}, nil)
}

func status(t *testing.T, url string, hdr map[string]string, host string) int {
	t.Helper()
	req, _ := http.NewRequest(http.MethodPost, url, strings.NewReader(`{}`))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json, text/event-stream")
	for k, v := range hdr {
		req.Header.Set(k, v)
	}
	if host != "" {
		req.Host = host
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	return resp.StatusCode
}

func TestMCPServerStartsOffAndNeedsAToken(t *testing.T) {
	f := newMCPFixture(t)
	code, out := f.call(http.MethodGet, "", nil, nil)
	if code != 200 || out["running"] != false || out["token_set"] != false || out["auto_start"] != false || out["port"] != float64(7779) {
		t.Fatalf("default: %d %v", code, out)
	}
	code, out = f.call(http.MethodPost, "/activate", map[string]any{}, nil)
	if code != http.StatusConflict || !strings.Contains(out["error"].(string), "token") {
		t.Fatalf("activate with no token: %d %v", code, out)
	}
}

func TestMCPServerTokenIsShownOnceAndStoredHashed(t *testing.T) {
	f := newMCPFixture(t)
	tok := f.newToken()
	if !strings.HasPrefix(tok, "ttsmcp_") {
		t.Fatalf("token %q", tok)
	}
	if strings.Contains(f.core.saved(), tok) {
		t.Fatal("the token itself was saved")
	}
	if !strings.Contains(f.core.saved(), "token_sha256") {
		t.Fatal("no hash saved")
	}
	// No answer carries it again.
	_, out := f.call(http.MethodGet, "", nil, nil)
	if b, _ := json.Marshal(out); strings.Contains(string(b), tok) || out["token_set"] != true {
		t.Fatalf("status: %v", out)
	}
	_, out = f.call(http.MethodPut, "", map[string]any{"auto_start": true}, nil)
	if b, _ := json.Marshal(out); strings.Contains(string(b), tok) || strings.Contains(string(b), "sha") {
		t.Fatalf("put: %v", out)
	}
}

func TestMCPServerEndToEnd(t *testing.T) {
	f := newMCPFixture(t)
	tok := f.newToken()
	f.start()

	// It listens on loopback and nowhere else.
	if _, addr := mcpRunnerOf(f.c).running(); !strings.HasPrefix(addr, "127.0.0.1:") {
		t.Fatalf("bound %q", addr)
	}

	// Refused: no token, a wrong token, a foreign origin, a rebound host name.
	if got := status(t, f.endpoint(), nil, ""); got != 401 {
		t.Errorf("no token: %d", got)
	}
	if got := status(t, f.endpoint(), map[string]string{"Authorization": "Bearer ttsmcp_wrong"}, ""); got != 401 {
		t.Errorf("wrong token: %d", got)
	}
	if got := status(t, f.endpoint(), map[string]string{"Authorization": "Bearer " + tok, "Origin": "http://evil.example"}, ""); got != 403 {
		t.Errorf("foreign origin: %d", got)
	}
	if got := status(t, f.endpoint(), map[string]string{"Authorization": "Bearer " + tok}, "evil.example"); got != 403 {
		t.Errorf("rebound host: %d", got)
	}
	// Only /mcp answers.
	if got := status(t, "http://127.0.0.1:"+strconv.Itoa(f.port)+"/", map[string]string{"Authorization": "Bearer " + tok}, ""); got != 404 {
		t.Errorf("root: %d", got)
	}

	cs, err := f.client(tok)
	if err != nil {
		t.Fatal(err)
	}
	defer cs.Close()
	tools, err := cs.ListTools(context.Background(), nil)
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, tl := range tools.Tools {
		names = append(names, tl.Name)
	}
	if got := strings.Join(names, ","); got != "describe_capability,generate_speech,list_capabilities,list_models,run_capability,transcribe_audio" {
		t.Fatalf("tools = %s", got)
	}
	list, err := cs.CallTool(context.Background(), &sdk.CallToolParams{Name: "list_capabilities"})
	if err != nil || list.IsError {
		t.Fatalf("list: %v %+v", err, list)
	}
	text := list.Content[0].(*sdk.TextContent).Text
	if !strings.Contains(text, "audiocpp:kokoro") {
		t.Fatalf("catalog:\n%s", text)
	}
	// A remote client has no clips of this app to transcribe, so it is not offered speech to text.
	if strings.Contains(text, "whisper") {
		t.Fatalf("speech to text offered:\n%s", text)
	}
	run, err := cs.CallTool(context.Background(), &sdk.CallToolParams{Name: "run_capability", Arguments: map[string]any{"id": "audiocpp:kokoro", "prompt": "hello"}})
	if err != nil || run.IsError {
		t.Fatalf("run: %v %+v", err, run)
	}
	if _, ok := run.Content[0].(*sdk.AudioContent); !ok {
		t.Fatalf("no audio: %+v", run.Content)
	}
	// A clip name reaches nothing: the asr model refuses, the history stays closed.
	asr, err := cs.CallTool(context.Background(), &sdk.CallToolParams{Name: "run_capability", Arguments: map[string]any{"id": "audiocpp:whisper", "audio": "../../etc/passwd"}})
	if err != nil || !asr.IsError {
		t.Fatalf("asr: %v %+v", err, asr)
	}
}

func TestMCPServerReplacingTheTokenEndsTheOldOne(t *testing.T) {
	f := newMCPFixture(t)
	old := f.newToken()
	f.start()
	cs, err := f.client(old)
	if err != nil {
		t.Fatal(err)
	}
	cs.Close()
	fresh := f.newToken()
	if old == fresh {
		t.Fatal("same token twice")
	}
	if got := status(t, f.endpoint(), map[string]string{"Authorization": "Bearer " + old}, ""); got != 401 {
		t.Errorf("old token after rotation: %d", got)
	}
	cs, err = f.client(fresh)
	if err != nil {
		t.Fatalf("new token: %v", err)
	}
	cs.Close()
}

func TestMCPServerRevokeClosesTheListener(t *testing.T) {
	f := newMCPFixture(t)
	f.newToken()
	f.start()
	code, out := f.call(http.MethodDelete, "/token", nil, nil)
	if code != 200 || out["running"] != false || out["token_set"] != false {
		t.Fatalf("revoke: %d %v", code, out)
	}
	if strings.Contains(f.core.saved(), "token_sha256") {
		t.Fatal("the hash is still saved")
	}
	if _, err := net.DialTimeout("tcp", "127.0.0.1:"+strconv.Itoa(f.port), 300*time.Millisecond); err == nil {
		t.Fatal("still listening")
	}
	if code, _ = f.call(http.MethodPost, "/activate", map[string]any{}, nil); code != http.StatusConflict {
		t.Fatalf("activate after revoke: %d", code)
	}
}

func TestMCPServerStopAndPortInUse(t *testing.T) {
	f := newMCPFixture(t)
	f.newToken()
	f.start()
	if code, out := f.call(http.MethodPost, "/stop", map[string]any{}, nil); code != 200 || out["running"] != false {
		t.Fatalf("stop: %d %v", code, out)
	}
	// The port is taken by someone else.
	ln, err := net.Listen("tcp", "127.0.0.1:"+strconv.Itoa(f.port))
	if err != nil {
		t.Fatal(err)
	}
	defer ln.Close()
	code, out := f.call(http.MethodPost, "/activate", map[string]any{}, nil)
	if code != http.StatusConflict || !strings.Contains(out["error"].(string), "not free") {
		t.Fatalf("busy port: %d %v", code, out)
	}
	if _, out = f.call(http.MethodGet, "", nil, nil); out["error"] == nil {
		t.Fatalf("the status does not say why: %v", out)
	}
}

func TestMCPServerSettingsAreChecked(t *testing.T) {
	f := newMCPFixture(t)
	for name, body := range map[string]any{
		"low port":     map[string]any{"port": 80},
		"big port":     map[string]any{"port": 70000},
		"public port":  map[string]any{"port": PublicPort},
		"unknown":      map[string]any{"host": "0.0.0.0"},
		"a token set":  map[string]any{"token_sha256": strings.Repeat("a", 64)},
		"text as port": map[string]any{"port": "7779"},
	} {
		if code, _ := f.call(http.MethodPut, "", body, nil); code != http.StatusBadRequest {
			t.Errorf("%s: %d", name, code)
		}
	}
	if code, _ := f.call(http.MethodPut, "", map[string]any{"port": 7800, "auto_start": true}, nil); code != 200 {
		t.Errorf("good settings: %d", code)
	}
}

func TestMCPServerRoutesRefuseOtherMachinesAndOtherContentTypes(t *testing.T) {
	f := newMCPFixture(t)
	fwd := map[string]string{"X-Forwarded-For": "192.168.1.9"}
	for _, c := range []struct{ m, p string }{{"GET", ""}, {"PUT", ""}, {"POST", "/token"}, {"DELETE", "/token"}, {"POST", "/activate"}, {"POST", "/stop"}} {
		if code, _ := f.call(c.m, c.p, map[string]any{}, fwd); code != http.StatusForbidden {
			t.Errorf("%s %s forwarded: %d", c.m, c.p, code)
		}
	}
	if strings.Contains(f.core.saved(), "token_sha256") {
		t.Fatal("a refused request made a token")
	}
	req, _ := http.NewRequest(http.MethodPost, f.front+"/api/go-data/mcp-server/token", strings.NewReader("x=1"))
	req.Host = "127.0.0.1:" + strconv.Itoa(testPort)
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusUnsupportedMediaType {
		t.Errorf("form post: %d", resp.StatusCode)
	}
	// Every route that changes anything is privileged in the claim (control port only).
	for _, c := range registeredClaims() {
		if c.Switch != "core-mcp-server" {
			continue
		}
		for _, p := range c.Patterns {
			if strings.HasPrefix(p, "GET ") {
				continue
			}
			found := false
			for _, l := range c.Privileged {
				found = found || l == p
			}
			if !found {
				t.Errorf("%s is not privileged", p)
			}
		}
	}
}

func TestMCPServerFollowsTheCore(t *testing.T) {
	f := newMCPFixture(t)
	f.newToken()
	f.start()
	f.c.Set("", "") // the control API goes away: the listener goes with it
	if running, _ := mcpRunnerOf(f.c).running(); running {
		t.Fatal("still running after the core went away")
	}
	if _, err := net.DialTimeout("tcp", "127.0.0.1:"+strconv.Itoa(f.port), 300*time.Millisecond); err == nil {
		t.Fatal("still listening")
	}
}

func TestMCPServerAutoStart(t *testing.T) {
	fc := newMCPCore(t)
	port := freePort(t)
	_, hash, _ := mcp.NewToken()
	fc.setSection(t, map[string]any{"auto_start": true, "port": port, "token_sha256": hash})
	core := &Core{}
	core.Set(fc.srv.URL, fakeToken)
	if _, err := NewHandler(Config{Root: exportFixture(t), Port: testPort, Routes: routes(t, "core-mcp-server"), Core: core}); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { mcpRunnerOf(core).stop() })
	waitFor(t, func() bool { r, _ := mcpRunnerOf(core).running(); return r })

	// Without a token the setting alone starts nothing.
	fc2 := newMCPCore(t)
	fc2.setSection(t, map[string]any{"auto_start": true, "port": freePort(t)})
	core2 := &Core{}
	core2.Set(fc2.srv.URL, fakeToken)
	if _, err := NewHandler(Config{Root: exportFixture(t), Port: testPort, Routes: routes(t, "core-mcp-server"), Core: core2}); err != nil {
		t.Fatal(err)
	}
	time.Sleep(300 * time.Millisecond)
	if r, _ := mcpRunnerOf(core2).running(); r {
		t.Fatal("started without a token")
	}
}

func TestMCPServerOffByDefaultAtStartup(t *testing.T) {
	fc := newMCPCore(t)
	core := &Core{}
	core.Set(fc.srv.URL, fakeToken)
	if _, err := NewHandler(Config{Root: exportFixture(t), Port: testPort, Routes: routes(t, "core-mcp-server"), Core: core}); err != nil {
		t.Fatal(err)
	}
	time.Sleep(300 * time.Millisecond)
	if r, _ := mcpRunnerOf(core).running(); r {
		t.Fatal("running with nothing saved")
	}
}

func waitFor(t *testing.T, ok func() bool) {
	t.Helper()
	for i := 0; i < 100; i++ {
		if ok() {
			return
		}
		time.Sleep(30 * time.Millisecond)
	}
	t.Fatal("condition not reached")
}

// On the normal port, with a control port, nothing that changes anything is served.
func TestMCPServerChangesAreRefusedOnTheNormalPort(t *testing.T) {
	fc := newMCPCore(t)
	core := &Core{}
	core.Set(fc.srv.URL, fakeToken)
	h, err := NewHandler(Config{Root: exportFixture(t), Port: testPort, Routes: routes(t, "core-mcp-server"), Core: core,
		Privileged: PrivilegedBlocked, ControlPort: 7999})
	if err != nil {
		t.Fatal(err)
	}
	front := httptest.NewServer(h)
	defer front.Close()
	t.Cleanup(func() { mcpRunnerOf(core).stop() })
	f := &mcpFixture{t: t, core: fc, c: core, front: front.URL, port: freePort(t)}
	for _, c := range []struct{ m, p string }{{"PUT", ""}, {"POST", "/token"}, {"DELETE", "/token"}, {"POST", "/activate"}, {"POST", "/stop"}} {
		if code, _ := f.call(c.m, c.p, map[string]any{}, nil); code != http.StatusForbidden {
			t.Errorf("%s %s: %d", c.m, c.p, code)
		}
	}
	if strings.Contains(fc.saved(), "token_sha256") {
		t.Fatal("a refused request made a token")
	}
	if code, _ := f.call(http.MethodGet, "", nil, nil); code != 200 {
		t.Errorf("status: %d", code)
	}
}

// A replaced token ends the sessions the old one opened, and the status shows where it listens.
func TestMCPServerRotationEndsOldSessions(t *testing.T) {
	f := newMCPFixture(t)
	old := f.newToken()
	f.start()
	cs, err := f.client(old)
	if err != nil {
		t.Fatal(err)
	}
	defer cs.Close()
	if _, err := cs.ListTools(context.Background(), nil); err != nil {
		t.Fatal(err)
	}
	fresh := f.newToken()
	if running, _ := mcpRunnerOf(f.c).running(); !running {
		t.Fatal("the listener did not come back with the new token")
	}
	if _, err := cs.ListTools(context.Background(), nil); err == nil {
		t.Fatal("a session of the old token still works")
	}
	cs2, err := f.client(fresh)
	if err != nil {
		t.Fatalf("new token: %v", err)
	}
	cs2.Close()
	// A saved port change does not move a running listener; the status says where it is.
	other := freePort(t)
	_, out := f.call(http.MethodPut, "", map[string]any{"port": other}, nil)
	if !strings.Contains(out["url"].(string), ":"+strconv.Itoa(f.port)+"/") {
		t.Fatalf("url = %v, listener is on %d", out["url"], f.port)
	}
}

// Replacing or revoking the token while a start is racing must never bring the old one back.
func TestMCPServerTokenChangesDoNotRaceWithStart(t *testing.T) {
	for i := 0; i < 20; i++ {
		f := newMCPFixture(t)
		f.newToken()
		if code, _ := f.call(http.MethodPut, "", map[string]any{"port": f.port}, nil); code != 200 {
			t.Fatal(code)
		}
		var wg sync.WaitGroup
		wg.Add(2)
		go func() { defer wg.Done(); f.call(http.MethodPost, "/activate", map[string]any{}, nil) }()
		var fresh string
		go func() {
			defer wg.Done()
			_, out := f.call(http.MethodPost, "/token", map[string]any{}, nil)
			fresh, _ = out["token"].(string)
		}()
		wg.Wait()
		running, _ := mcpRunnerOf(f.c).running()
		if !running {
			f.call(http.MethodPost, "/activate", map[string]any{}, nil)
		}
		if fresh == "" {
			t.Fatal("no token")
		}
		if got := status(t, f.endpoint(), map[string]string{"Authorization": "Bearer " + fresh}, ""); got == 401 {
			t.Fatalf("round %d: the new token is refused", i)
		}
		// And a revoke leaves nothing listening and nothing open.
		f.call(http.MethodDelete, "/token", nil, nil)
		if r, _ := mcpRunnerOf(f.c).running(); r {
			t.Fatalf("round %d: running after revoke", i)
		}
		mcpRunnerOf(f.c).stop()
	}
}

func TestThisMachineRefusesMoreProxyHeaders(t *testing.T) {
	for _, h := range []string{"Cf-Connecting-Ip", "True-Client-Ip", "X-Client-Ip", "X-Real-Ip"} {
		r := httptest.NewRequest(http.MethodGet, "/", nil)
		r.RemoteAddr = "127.0.0.1:5555"
		if !thisMachine(r) {
			t.Fatal("plain loopback refused")
		}
		r.Header.Set(h, "203.0.113.9")
		if thisMachine(r) {
			t.Errorf("%s accepted", h)
		}
	}
}
