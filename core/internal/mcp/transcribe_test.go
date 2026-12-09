package mcp

import (
	"context"
	"errors"
	"strings"
	"testing"

	sdk "github.com/modelcontextprotocol/go-sdk/mcp"
)

type fakeClips struct{}

func (fakeClips) Recent(context.Context) []string { return []string{"take-1"} }
func (fakeClips) Open(_ context.Context, name string) ([]byte, error) {
	if name != "take-1" {
		return nil, errors.New("there is no such clip")
	}
	return fakeWav(), nil
}

func TestSpeechToTextCapability(t *testing.T) {
	control := &fakeControl{models: []map[string]any{
		{"id": "parakeet", "name": "Parakeet", "installed": true, "task": "asr", "family": "parakeet_tdt", "transcribes": true},
		{"id": "lfm", "name": "LFM", "installed": true, "task": "tts", "family": "lfm2_audio", "transcribes": true},
	}}
	cs := connectWith(t, Options{Providers: []Provider{AudioCPPProvider(control)}, Clips: fakeClips{}}, nil)
	call := func(tool string, args map[string]any) (string, bool) {
		t.Helper()
		res, err := cs.CallTool(context.Background(), &sdk.CallToolParams{Name: tool, Arguments: args})
		if err != nil {
			t.Fatal(err)
		}
		var b strings.Builder
		for _, c := range res.Content {
			if v, ok := c.(*sdk.TextContent); ok {
				b.WriteString(v.Text)
			}
		}
		return b.String(), res.IsError
	}
	if out, _ := call("list_capabilities", map[string]any{"kind": "asr"}); !strings.Contains(out, "audiocpp:parakeet") || !strings.Contains(out, "audiocpp:lfm-asr") {
		t.Errorf("list: %s", out)
	}
	if out, _ := call("describe_capability", map[string]any{"id": "audiocpp:parakeet"}); !strings.Contains(out, "take-1") || !strings.Contains(out, "prompt: none") {
		t.Errorf("describe: %s", out)
	}
	if out, bad := call("run_capability", map[string]any{"id": "audiocpp:lfm-asr", "audio": "take-1"}); bad || !strings.Contains(out, "hello world") {
		t.Errorf("run: %v %s", bad, out)
	}
	if got := control.posts[len(control.posts)-1]; got["model"] != "lfm-asr" || got["audio"] == "" {
		t.Errorf("posted %v", got)
	}
	for name, args := range map[string]map[string]any{
		"no audio":      {"id": "audiocpp:parakeet"},
		"a prompt":      {"id": "audiocpp:parakeet", "audio": "take-1", "prompt": "hi"},
		"unknown clip":  {"id": "audiocpp:parakeet", "audio": "nothing"},
		"audio for tts": {"id": "audiocpp:lfm", "audio": "take-1", "prompt": "hi"},
	} {
		if out, bad := call("run_capability", args); !bad {
			t.Errorf("%s was taken: %s", name, out)
		}
	}
}
