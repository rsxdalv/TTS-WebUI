package react_ui_backend

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/mcp"
)

const mmsRecord = `{"id":"mms-tts","name":"MMS","pkg":"tts_webui_extension.mms","nav":{"group":"Text-to-Speech"},
 "ext":{"generate":{"url":"/api/gradio/mms","method":"POST","omit":["use_random_seed"]}},
 "permissions":{"host":["state.reset"],"logic":[]}}`

const mmsPage = `{"schema":1,"id":"mms-tts","state":{"text":"","speed":1,"use_random_seed":true},
 "root":{"type":"div","children":[{"type":"TextArea","props":{"bind":"text"}},{"type":"Slider","props":{"bind":"speed","min":0.5,"max":2,"step":0.1}}]}}`

// mmsInstall is a root with one installed engine that carries its page.
func mmsInstall(t *testing.T) string {
	t.Helper()
	root := t.TempDir()
	ui := filepath.Join(root, ".venvs", "tts_webui_extension.mms", "Lib", "site-packages", "tts_webui_extension", "mms", "ui")
	if err := os.MkdirAll(ui, 0o755); err != nil {
		t.Fatal(err)
	}
	for name, data := range map[string]string{"extension.json": mmsRecord, "page.json": mmsPage} {
		if err := os.WriteFile(filepath.Join(ui, name), []byte(data), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return root
}

// The run itself is the gradio package's (TestAnExtensionPageRunsThroughItsEngine there); here, that a page's run
// reaches the launcher through the server's Core.
func TestAnExtensionPageRunAsksTheLauncherForItsEngine(t *testing.T) {
	var asked []string
	ctl := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		asked = append(asked, r.Method+" "+r.URL.Path+" "+r.Header.Get(coreTokenHeader))
		w.WriteHeader(http.StatusNotFound)
	}))
	t.Cleanup(ctl.Close)
	core := &Core{}
	core.Set(ctl.URL, "tok")
	provider := mcp.PagesProvider(enginePages{root: mmsInstall(t), core: core})
	_, err := provider.Run(context.Background(), "mms-tts", mcp.RunRequest{Prompt: "hello"})
	if err == nil || !strings.Contains(err.Error(), "is not installed as an engine") {
		t.Fatalf("run: %v", err)
	}
	if strings.Join(asked, ",") != "POST /api/engines/tts_webui_extension.mms/open tok" {
		t.Fatalf("the launcher was asked %v", asked)
	}
}

func TestExtensionPagesThatAreNotEngineCallsAreLeftOut(t *testing.T) {
	root := mmsInstall(t)
	// the audio.cpp page of a hand-installed record calls the app's own route, not an engine
	pages, err := enginePages{root: root}.Pages(context.Background())
	if err != nil || len(pages) != 1 || pages[0].Route != "mms" || !pages[0].Speech || strings.Join(pages[0].Omit, ",") != "use_random_seed" {
		t.Fatalf("%+v %v", pages, err)
	}
	empty, err := enginePages{root: t.TempDir()}.Pages(context.Background())
	if err != nil || len(empty) != 0 {
		t.Fatalf("%+v %v", empty, err)
	}
}
