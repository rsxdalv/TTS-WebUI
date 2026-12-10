package mcp

import (
	"context"
	"sync"
	"testing"
	"time"

	sdk "github.com/modelcontextprotocol/go-sdk/mcp"
)

// slowProvider is one installed capability whose run waits to be released, like an engine that
// takes minutes.
type slowProvider struct{ release chan struct{} }

func (slowProvider) Name() string { return "slow" }
func (slowProvider) List(context.Context) ([]Capability, error) {
	return []Capability{{ID: "m", Kind: "tts", Engine: "test", Name: "M", Ready: true}}, nil
}
func (slowProvider) Describe(context.Context, string) (Detail, error) {
	return Detail{Capability: Capability{ID: "m", Kind: "tts", Engine: "test", Name: "M", Ready: true}}, nil
}
func (p slowProvider) Run(ctx context.Context, _ string, _ RunRequest) (RunResult, error) {
	select {
	case <-p.release:
		return RunResult{WAV: fakeWav()}, nil
	case <-ctx.Done():
		return RunResult{}, ctx.Err()
	}
}

func connectProgress(t *testing.T, p Provider, onProgress func(*sdk.ProgressNotificationParams)) *sdk.ClientSession {
	t.Helper()
	ctx, cancel := context.WithCancel(context.Background())
	t.Cleanup(cancel)
	ct, st := sdk.NewInMemoryTransports()
	ss, err := NewWith(nil, Options{Providers: []Provider{p}}).Connect(ctx, st, nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = ss.Close() })
	client := sdk.NewClient(&sdk.Implementation{Name: "test"}, &sdk.ClientOptions{
		ProgressNotificationHandler: func(_ context.Context, r *sdk.ProgressNotificationClientRequest) {
			onProgress(r.Params)
		},
	})
	cs, err := client.Connect(ctx, ct, nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = cs.Close() })
	return cs
}

func TestRunCapabilitySendsProgressWhileItRuns(t *testing.T) {
	old := progressEvery
	progressEvery = 20 * time.Millisecond
	t.Cleanup(func() { progressEvery = old })

	var mu sync.Mutex
	var got []*sdk.ProgressNotificationParams
	prov := slowProvider{release: make(chan struct{})}
	cs := connectProgress(t, prov, func(p *sdk.ProgressNotificationParams) {
		mu.Lock()
		got = append(got, p)
		mu.Unlock()
	})

	params := &sdk.CallToolParams{Name: "run_capability", Arguments: map[string]any{"id": "slow:m", "prompt": "hi"}}
	params.SetProgressToken("tok-1")
	go func() {
		time.Sleep(120 * time.Millisecond)
		close(prov.release)
	}()
	res, err := cs.CallTool(context.Background(), params)
	if err != nil || res.IsError {
		t.Fatalf("call: %v %+v", err, res)
	}
	mu.Lock()
	n := len(got)
	first := got[0]
	mu.Unlock()
	if n < 2 {
		t.Fatalf("expected a few heartbeats during a 120 ms run, got %d", n)
	}
	if first.ProgressToken != "tok-1" || first.Progress <= 0 {
		t.Fatalf("heartbeat = %+v", first)
	}

	// None after the answer: the sender is stopped before the tool returns.
	time.Sleep(80 * time.Millisecond)
	mu.Lock()
	after := len(got)
	mu.Unlock()
	if after != n {
		t.Fatalf("%d heartbeats arrived after the answer", after-n)
	}
}

func TestNoProgressWithoutAToken(t *testing.T) {
	old := progressEvery
	progressEvery = 10 * time.Millisecond
	t.Cleanup(func() { progressEvery = old })

	var mu sync.Mutex
	count := 0
	prov := slowProvider{release: make(chan struct{})}
	cs := connectProgress(t, prov, func(*sdk.ProgressNotificationParams) {
		mu.Lock()
		count++
		mu.Unlock()
	})
	go func() {
		time.Sleep(80 * time.Millisecond)
		close(prov.release)
	}()
	res, err := cs.CallTool(context.Background(), &sdk.CallToolParams{Name: "run_capability",
		Arguments: map[string]any{"id": "slow:m", "prompt": "hi"}})
	if err != nil || res.IsError {
		t.Fatalf("call: %v %+v", err, res)
	}
	time.Sleep(30 * time.Millisecond)
	mu.Lock()
	defer mu.Unlock()
	if count != 0 {
		t.Fatalf("%d progress notifications to a caller that asked for none", count)
	}
}

// Every tool says it talks only to this app, and the ones that make audio say they destroy nothing:
// without that a client asks the user before each call.
func TestToolsCarryHints(t *testing.T) {
	cs := connectWith(t, Options{Providers: []Provider{slowProvider{}}}, mustBackend(t))
	res, err := cs.ListTools(context.Background(), nil)
	if err != nil {
		t.Fatal(err)
	}
	if len(res.Tools) != 6 {
		t.Fatalf("expected 6 tools, got %d", len(res.Tools))
	}
	for _, tool := range res.Tools {
		a := tool.Annotations
		if a == nil || a.OpenWorldHint == nil || *a.OpenWorldHint {
			t.Errorf("%s: no closed-world hint", tool.Name)
			continue
		}
		if !a.ReadOnlyHint && (a.DestructiveHint == nil || *a.DestructiveHint) {
			t.Errorf("%s: not read-only and not marked non-destructive", tool.Name)
		}
	}
}

func mustBackend(t *testing.T) *Backend {
	t.Helper()
	b, err := NewBackend("http://127.0.0.1:1/v1")
	if err != nil {
		t.Fatal(err)
	}
	return b
}
