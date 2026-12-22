package gradio

import (
	"context"
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/mcp"
)

const mmsPage = `{"schema":1,"id":"mms-tts","state":{"text":"","speed":1,"use_random_seed":true},
 "root":{"type":"div","children":[{"type":"TextArea","props":{"bind":"text"}},{"type":"Slider","props":{"bind":"speed","min":0.5,"max":2,"step":0.1}}]}}`

// stubPages is the MCP server's page source with one page, run by Engines.Audio as the server's is.
type stubPages struct{ engines Engines }

func (stubPages) Pages(context.Context) ([]mcp.Page, error) {
	return []mcp.Page{{ID: "mms-tts", Name: "MMS", Route: "mms", Omit: []string{"use_random_seed"}, JSON: []byte(mmsPage), Speech: true, Ready: true}}, nil
}

func (p stubPages) Generate(ctx context.Context, page mcp.Page, body map[string]any) ([]byte, error) {
	return p.engines.Audio(ctx, page.Route, body)
}

// A stub engine, not a model: the call the page would make reaches it, and the file its answer
// names is read from it.
func TestAnExtensionPageRunsThroughItsEngine(t *testing.T) {
	stub := newStubGradio(t)
	wav := "RIFF\x24\x00\x00\x00WAVEfmt stub"
	core := engineCoreFor(t, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/gradio_api/file=") {
			if strings.HasSuffix(r.URL.Path, "missing.wav") {
				http.NotFound(w, r)
				return
			}
			_, _ = io.WriteString(w, wav)
			return
		}
		stub.srv.Config.Handler.ServeHTTP(w, r)
	}))
	backend, err := engineBackend(context.Background(), core, "tts_webui_extension.mms", true)
	if err != nil {
		t.Fatal(err)
	}
	answer := func(url string) {
		stub.script[1] = []string{stub.completed(`[{"path":"C:/tmp/a.wav","url":"` + url + `","meta":{"_type":"gradio.FileData"}},{},"outputs/x",null]`)}
	}
	answer(backend + "gradio_api/file=C:/tmp/a.wav")

	src := stubPages{engines: Engines{Root: t.TempDir(), Core: core}}
	provider := mcp.PagesProvider(src)
	ctx := context.Background()
	caps, err := provider.List(ctx)
	if err != nil || len(caps) != 1 || caps[0].ID != "mms-tts" || caps[0].Kind != "tts" || !caps[0].Ready {
		t.Fatalf("list = %+v %v", caps, err)
	}
	res, err := provider.Run(ctx, "mms-tts", mcp.RunRequest{Prompt: "hello", Params: map[string]any{"speed": 1.5}})
	if err != nil || string(res.WAV) != wav {
		t.Fatalf("run = %q %v", res.WAV, err)
	}
	if join := stub.lastJoin(); !strings.HasPrefix(join, `{"data":["hello",1.5,`) {
		t.Fatalf("the engine got %s", join)
	}

	// A file that is gone, and an answer that points somewhere else, are errors: nothing foreign is fetched.
	answer(backend + "gradio_api/file=C:/tmp/missing.wav")
	if _, err := provider.Run(ctx, "mms-tts", mcp.RunRequest{Prompt: "hello"}); err == nil {
		t.Fatal("a missing file was taken as audio")
	}
	answer("http://example.com/a.wav")
	if _, err := provider.Run(ctx, "mms-tts", mcp.RunRequest{Prompt: "hello"}); err == nil || !strings.Contains(err.Error(), "no audio file") {
		t.Fatalf("a foreign address: %v", err)
	}
}

func TestAudioAddressOfAnAnswer(t *testing.T) {
	file := map[string]any{"url": "u"}
	for name, answer := range map[string]any{
		"history item": map[string]any{"audio": file},
		"envelope":     map[string]any{"history": map[string]any{"audio": file}},
		"chunks":       []any{map[string]any{"audio": file}, map[string]any{"audio": "other"}},
		"plain string": map[string]any{"audio": "u"},
	} {
		if got := audioAddress(answer); got != "u" {
			t.Errorf("%s: %q", name, got)
		}
	}
	for _, none := range []any{nil, []any{}, map[string]any{}, "u", map[string]any{"audio": 3.0}} {
		if got := audioAddress(none); got != "" {
			t.Errorf("%v: %q", none, got)
		}
	}
}
