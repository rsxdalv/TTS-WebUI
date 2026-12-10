package mcp

import (
	"context"
	"encoding/base64"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"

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
	for name, auth := range map[string]string{"none": "", "empty": "Bearer ", "basic": "Basic abc", "lower": "bearer abc"} {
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
