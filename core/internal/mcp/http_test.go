package mcp

import (
	"context"
	"encoding/base64"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	sdk "github.com/modelcontextprotocol/go-sdk/mcp"
)

func TestTokenRoundTrip(t *testing.T) {
	tok, hash, err := NewToken()
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(tok, "ttsmcp_") || len(tok) < 40 || strings.Contains(hash, tok) {
		t.Fatalf("token %q hash %q", tok, hash)
	}
	if hash != HashToken(tok) || len(hash) != 64 {
		t.Fatalf("hash = %q", hash)
	}
	tok2, _, _ := NewToken()
	if tok == tok2 {
		t.Fatal("two tokens are equal")
	}
	if !TokenMatches(hash, tok) {
		t.Error("the token does not match its hash")
	}
	for _, bad := range []string{"", tok2, tok + "x", strings.ToUpper(tok)} {
		if TokenMatches(hash, bad) {
			t.Errorf("%q matched", bad)
		}
	}
	// A damaged stored hash opens nothing, not even the empty token.
	for _, h := range []string{"", "zz", hash[:10], strings.ToUpper(hash) + "00"} {
		if TokenMatches(h, "") || TokenMatches(h, tok) {
			t.Errorf("hash %q matched", h)
		}
	}
}

// bearer adds the token to every request of an SDK client.
type bearer struct{ token *atomic.Value }

func (b bearer) RoundTrip(r *http.Request) (*http.Response, error) {
	r = r.Clone(r.Context())
	r.Header.Set("Authorization", "Bearer "+b.token.Load().(string))
	return http.DefaultTransport.RoundTrip(r)
}

// A real MCP client over HTTP: it lists the tools, runs one, and is refused as soon as the token
// is replaced while the listener keeps running.
func TestHandlerForServesAClientAndFollowsTheToken(t *testing.T) {
	backend := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/v1/audio/speech":
			_, _ = w.Write(fakeWav())
		case "/v1/audio/transcriptions":
			_, _ = w.Write([]byte(`{"text":"heard it"}`))
		default:
			http.NotFound(w, r)
		}
	}))
	defer backend.Close()
	b, _ := NewBackend(backend.URL + "/v1")

	var valid atomic.Value
	valid.Store("first-token-first-token")
	var current atomic.Value
	current.Store("first-token-first-token")
	ts := httptest.NewServer(HandlerFor(func(*http.Request) *sdk.Server { return New(b) },
		func(got string) bool { return got == valid.Load().(string) }))
	defer ts.Close()

	ctx := context.Background()
	cs, err := sdk.NewClient(&sdk.Implementation{Name: "t"}, nil).Connect(ctx, &sdk.StreamableClientTransport{
		Endpoint:   ts.URL,
		HTTPClient: &http.Client{Transport: bearer{&current}},
	}, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer cs.Close()
	res, err := cs.CallTool(ctx, &sdk.CallToolParams{Name: "generate_speech", Arguments: map[string]any{"text": "hi"}})
	if err != nil || res.IsError {
		t.Fatalf("call: %v %+v", err, res)
	}

	// 3 MB of audio: more than the 1 MB the standalone server used to take.
	audio := base64.StdEncoding.EncodeToString(append(fakeWav(), make([]byte, 3<<20)...))
	res, err = cs.CallTool(ctx, &sdk.CallToolParams{Name: "transcribe_audio", Arguments: map[string]any{"audio_base64": audio}})
	if err != nil || res.IsError || firstText(res) != "heard it" {
		t.Fatalf("large call: %v %+v", err, res)
	}

	// The token is replaced: the old one stops working on the next request.
	valid.Store("second-token-second-token")
	if _, err := cs.CallTool(ctx, &sdk.CallToolParams{Name: "list_models"}); err == nil {
		t.Fatal("the old token still works")
	}
	// A client that connects with the new token is served.
	current.Store("second-token-second-token")
	cs2, err := sdk.NewClient(&sdk.Implementation{Name: "t"}, nil).Connect(ctx, &sdk.StreamableClientTransport{
		Endpoint:   ts.URL,
		HTTPClient: &http.Client{Transport: bearer{&current}},
	}, nil)
	if err != nil {
		t.Fatalf("the new token was refused: %v", err)
	}
	defer cs2.Close()
	if _, err := cs2.CallTool(ctx, &sdk.CallToolParams{Name: "list_models"}); err != nil {
		t.Fatal(err)
	}
}

func TestHandlerForRefusesWithoutAServer(t *testing.T) {
	ts := httptest.NewServer(HandlerFor(func(*http.Request) *sdk.Server { return nil }, func(string) bool { return true }))
	defer ts.Close()
	req, _ := http.NewRequest(http.MethodPost, ts.URL, strings.NewReader(`{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"x","version":"1"}}}`))
	req.Header.Set("Authorization", "Bearer abc")
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json, text/event-stream")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode < 400 {
		t.Fatalf("status %d", resp.StatusCode)
	}
}

func TestHandlerForBearerForms(t *testing.T) {
	ts := httptest.NewServer(HandlerFor(func(*http.Request) *sdk.Server { return New(nil) }, func(string) bool { return true }))
	defer ts.Close()
	for name, auth := range map[string]string{"none": "", "empty": "Bearer ", "basic": "Basic abc"} {
		req, _ := http.NewRequest(http.MethodPost, ts.URL, strings.NewReader(`{}`))
		if auth != "" {
			req.Header.Set("Authorization", auth)
		}
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		resp.Body.Close()
		if resp.StatusCode != http.StatusUnauthorized {
			t.Errorf("%s: %d", name, resp.StatusCode)
		}
	}
}

func TestListHidesSpeechToTextWithoutClips(t *testing.T) {
	fc := &fakeControl{models: []map[string]any{
		{"id": "whisper", "name": "Whisper", "installed": true, "task": "asr", "family": "whisper"},
		{"id": "kokoro", "name": "Kokoro", "installed": true, "task": "tts", "family": "kokoro"},
	}}
	without := &registry{providers: []Provider{AudioCPPProvider(fc)}}
	out := without.list(context.Background(), listArgs{})
	if strings.Contains(out, "whisper") || !strings.Contains(out, "kokoro") {
		t.Fatalf("without clips:\n%s", out)
	}
	with := &registry{providers: []Provider{AudioCPPProvider(fc)}, clips: nilClips{}}
	if out := with.list(context.Background(), listArgs{}); !strings.Contains(out, "whisper") {
		t.Fatalf("with clips:\n%s", out)
	}
}

type nilClips struct{}

func (nilClips) Recent(context.Context) []string              { return nil }
func (nilClips) Open(context.Context, string) ([]byte, error) { return nil, nil }

func TestBearerSchemeIsCaseInsensitive(t *testing.T) {
	for in, ok := range map[string]bool{"Bearer abc": true, "bearer abc": true, "BEARER abc": true, "Bearer  abc": true,
		"Bearer": false, "Bearer ": false, "Basic abc": false, "": false, "abc": false} {
		tok, got := bearerToken(in)
		if got != ok || (ok && tok != "abc") {
			t.Errorf("%q: %q %v", in, tok, got)
		}
	}
}

// One client cannot start a thousand sessions: each is a server of its own.
func TestNewSessionsAreCapped(t *testing.T) {
	var made atomic.Int32
	ts := httptest.NewServer(HandlerFor(func(*http.Request) *sdk.Server { made.Add(1); return New(nil) }, func(string) bool { return true }))
	defer ts.Close()
	init := `{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"x","version":"1"}}}`
	refused := 0
	var codes []int
	for i := 0; i < maxNewSessions+5; i++ {
		req, _ := http.NewRequest(http.MethodPost, ts.URL, strings.NewReader(init))
		req.Header.Set("Authorization", "Bearer abc")
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Accept", "application/json, text/event-stream")
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		resp.Body.Close()
		codes = append(codes, resp.StatusCode)
		if resp.StatusCode >= 400 {
			refused++
		}
	}
	if int(made.Load()) != maxNewSessions || refused != 5 {
		t.Fatalf("made %d servers, refused %d: %v", made.Load(), refused, codes)
	}
}

// Two uploads at a time; a third is told to come back. Small calls are not held up.
func TestLargeBodiesAreLimited(t *testing.T) {
	h := HandlerFor(func(*http.Request) *sdk.Server { return sdk.NewServer(&sdk.Implementation{Name: "t"}, nil) }, func(string) bool { return true })
	ts := httptest.NewServer(h)
	defer ts.Close()
	post := func(body io.Reader, length int64) *http.Request {
		req, _ := http.NewRequest(http.MethodPost, ts.URL, body)
		req.ContentLength = length // -1: unknown, so it counts as large
		req.Header.Set("Authorization", "Bearer abc")
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Accept", "application/json, text/event-stream")
		return req
	}
	// Two requests whose bodies never finish hold the two large slots.
	pr, pw := io.Pipe()
	defer pw.Close()
	for i := 0; i < maxBigInFlight; i++ {
		go func() {
			if resp, err := http.DefaultClient.Do(post(pr, -1)); err == nil {
				resp.Body.Close()
			}
		}()
	}
	time.Sleep(300 * time.Millisecond)
	resp, err := http.DefaultClient.Do(post(strings.NewReader("{}"), -1))
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusServiceUnavailable {
		t.Fatalf("third large request: %d", resp.StatusCode)
	}
	sr, err := http.DefaultClient.Do(post(strings.NewReader("{}"), 2))
	if err != nil {
		t.Fatal(err)
	}
	sr.Body.Close()
	if sr.StatusCode == http.StatusServiceUnavailable {
		t.Fatal("a small request was held up by large ones")
	}
}

func TestRedactText(t *testing.T) {
	cases := map[string]string{
		"open C:\\Users\\bob\\x.wav: no such file":  "open <path> no such file",
		"failed at /home/bob/.cache/m.bin (code 3)": "failed at <path> (code 3)",
		"dial tcp 127.0.0.1:7778: refused":          "dial tcp <address> refused",
		"the engine answered 500: out of memory":    "the engine answered 500: out of memory",
		"param \"duration_sec\" is at most 47":      "param \"duration_sec\" is at most 47",
	}
	for in, want := range cases {
		if got := redactText(in); got != want {
			t.Errorf("%q\n got %q\nwant %q", in, got, want)
		}
	}
}

func TestFreeTextThatNamesALocationIsRefused(t *testing.T) {
	for in, bad := range map[string]bool{
		"/etc/passwd": true, "~/secret.wav": true, "C:\\Windows\\a.wav": true, "c:/a.wav": true, "\\\\server\\share": true,
		"http://169.254.169.254/": true, "file:///x": true, "../up": true, "a/../b": true,
		"warm, close up": false, "low quality / noise": false, "a: b": false, "": false,
	} {
		err := checkValue(Param{Name: "p", Type: "string"}, in)
		if (err != nil) != bad {
			t.Errorf("%q: err=%v, want refused=%v", in, err, bad)
		}
	}
	// A choice from the list is not text to inspect.
	if err := checkValue(Param{Name: "p", Type: "enum", Values: []string{"/a"}}, "/a"); err != nil {
		t.Errorf("enum value refused: %v", err)
	}
}

func TestRedactOptionHidesPathsInToolErrors(t *testing.T) {
	fc := &fakeControl{models: catalog(0), postErr: errors.New(`open C:\\Users\\bob\\.cache\\m.bin failed (127.0.0.1:7999)`)}
	for _, redact := range []bool{false, true} {
		cs := connectWith(t, Options{Providers: []Provider{AudioCPPProvider(fc)}, Redact: redact}, nil)
		res, err := cs.CallTool(context.Background(), &sdk.CallToolParams{Name: "run_capability",
			Arguments: map[string]any{"id": "audiocpp:kokoro", "prompt": "hi"}})
		if err != nil || !res.IsError {
			t.Fatalf("redact=%v: %v %+v", redact, err, res)
		}
		msg := firstText(res)
		if redact && (strings.Contains(msg, "bob") || strings.Contains(msg, "7999")) {
			t.Errorf("not redacted: %q", msg)
		}
		if !redact && !strings.Contains(msg, "bob") {
			t.Errorf("a local caller lost the detail: %q", msg)
		}
	}
}

// Requests inside a session do not build a server of their own: that would load the settings and
// make six tools for every call.
func TestOnlyANewSessionBuildsAServer(t *testing.T) {
	var made atomic.Int32
	ts := httptest.NewServer(HandlerFor(func(*http.Request) *sdk.Server { made.Add(1); return New(nil) }, func(string) bool { return true }))
	defer ts.Close()
	cs, err := sdk.NewClient(&sdk.Implementation{Name: "t"}, nil).Connect(context.Background(), &sdk.StreamableClientTransport{Endpoint: ts.URL,
		HTTPClient: &http.Client{Transport: bearer{func() *atomic.Value { v := new(atomic.Value); v.Store("abc"); return v }()}}}, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer cs.Close()
	opened := made.Load() // the client's own connecting requests
	for i := 0; i < 5; i++ {
		if _, err := cs.ListTools(context.Background(), nil); err != nil {
			t.Fatal(err)
		}
	}
	if n := made.Load(); n != opened || n > 2 {
		t.Fatalf("%d servers built after connecting, %d after five more calls", opened, n)
	}
}
