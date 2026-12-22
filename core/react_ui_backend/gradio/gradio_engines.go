package gradio

// P6: an api name that an own-venv engine owns goes to that engine's process,
// not to the Gradio host. The Vite page is unchanged: it still posts to
// /api/gradio/<name>. Go looks the name up in engineOwners, asks the launcher
// (control API /api/engines/<pkg>) whether that package is an installed
// own-venv engine, starts it if it is not running, waits until it answers, and
// then makes the same Gradio call against the engine's address at the router
// (http://127.0.0.1:<public port>/<pkg>/).
//
// A package that is not an own-venv engine (not "proxy": "native" in
// extensions.json) is not served by anything: the Gradio host is gone, so the
// call fails like a call to a backend that is down. An engine that is native but
// not installed is an error of its own.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/react_ui_backend/jsjson"
)

// engineOwners maps a Vite api name to the package whose Gradio tab defines
// it. Add the names of an engine here when it is converted.
var engineOwners = map[string]string{
	"kokoro_generate": "tts_webui_extension.kokoro",

	"mms":              "tts_webui_extension.mms",
	"mms_unload_model": "tts_webui_extension.mms",

	"chatterbox_tts":          "tts_webui_extension.chatterbox",
	"get_chatterbox_voices":   "tts_webui_extension.chatterbox",
	"chatterbox_unload_model": "tts_webui_extension.chatterbox",

	"vall_e_x_generate":                  "tts_webui_extension.vall_e_x",
	"vall_e_x_split_text_into_sentences": "tts_webui_extension.vall_e_x",
	"vall_e_x_tokenize":                  "tts_webui_extension.vall_e_x",

	"musicgen": "tts_webui_extension.musicgen",
	"magnet":   "tts_webui_extension.magnet",

	"musicgen_audiogen_get_models":     "tts_webui_extension.musicgen",
	"musicgen_audiogen_open_model_dir": "tts_webui_extension.musicgen",
	"musicgen_audiogen_unload_model":   "tts_webui_extension.musicgen",

	"magnet_get_models":     "tts_webui_extension.magnet",
	"magnet_open_model_dir": "tts_webui_extension.magnet",
	"magnet_unload_model":   "tts_webui_extension.magnet",

	"stable_audio_generate":     "tts_webui_extension.stable_audio",
	"stable_audio_status":       "tts_webui_extension.stable_audio",
	"stable_audio_load_model":   "tts_webui_extension.stable_audio",
	"stable_audio_unload_model": "tts_webui_extension.stable_audio",
	"stable_audio_download":     "tts_webui_extension.stable_audio",

	"mmaudio_generate":     "tts_webui_extension.mmaudio",
	"mmaudio_unload_model": "tts_webui_extension.mmaudio",

	"tangoflux_generate": "tts_webui_extension.tangoflux",

	"kyutai_tts_generate": "tts_webui_extension.kyutai_tts",

	"orpheus_tts_generate":     "tts_webui_extension.orpheus",
	"orpheus_tts_unload_model": "tts_webui_extension.orpheus",

	"ace_step_infer": "tts_webui_extension.ace_step",

	"ace_music_flash_generate": "tts_webui_extension.ace_music_flash",

	"bark":                           "tts_webui_extension.bark",
	"bark_voice_tokenizer_load":      "tts_webui_extension.bark",
	"bark_voice_generate":            "tts_webui_extension.bark",
	"reload_old_generation_dropdown": "tts_webui_extension.bark",
	"bark_favorite":                  "tts_webui_extension.bark",
	"save_config_bark":               "tts_webui_extension.bark",
	"get_config_bark":                "tts_webui_extension.bark",
	"encodec_decode":                 "tts_webui_extension.bark",

	"tortoise":                "tts_webui_extension.tortoise_tts",
	"tortoise_refresh_models": "tts_webui_extension.tortoise_tts",
	"tortoise_refresh_voices": "tts_webui_extension.tortoise_tts",
	"tortoise_unload_model":   "tts_webui_extension.tortoise_tts",

	"maha":                    "tts_webui_extension.maha_tts",
	"maha_tts_refresh_voices": "tts_webui_extension.maha_tts",
	"maha_tts_unload_model":   "tts_webui_extension.maha_tts",

	"rvc":              "tts_webui_extension.rvc",
	"rvc_model_reload": "tts_webui_extension.rvc",
	"rvc_index_reload": "tts_webui_extension.rvc",
	"rvc_model_open":   "tts_webui_extension.rvc",
	"rvc_index_open":   "tts_webui_extension.rvc",
	"rvc_unload_model": "tts_webui_extension.rvc",

	"demucs":       "tts_webui_extension.demucs",
	"demucs_stems": "tts_webui_extension.demucs",

	"ultrasinger_generate": "tts_webui_extension.ultrasinger",

	"vocos_wav": "tts_webui_extension.vocos",
	"vocos_npz": "tts_webui_extension.vocos",
}

var (
	errNotEngine = errors.New("not an own-venv engine")
	// engineReadyWait is how long a call waits for a starting engine (loading
	// torch can take a while). Tests shorten it.
	engineReadyWait = 5 * time.Minute
	enginePoll      = 500 * time.Millisecond
)

// Launcher sends one request to the launcher's control API, with its token. Nil is a server that has none.
type Launcher func(ctx context.Context, method, path string, body io.Reader, contentType string) (*http.Response, error)

var errNoLauncher = errors.New("the core API is not available")

func (l Launcher) do(ctx context.Context, method, path string, body io.Reader, contentType string) (*http.Response, error) {
	if l == nil {
		return nil, errNoLauncher
	}
	return l(ctx, method, path, body, contentType)
}

type engineAnswer struct {
	State      string `json:"state"`
	Error      string `json:"error"`
	PublicPort int    `json:"public_port"`
	Path       string `json:"path"`
}

func engineGet(ctx context.Context, core Launcher, method, pkg string) (engineAnswer, int, error) {
	path := "/api/engines/" + pkg
	body, ct := io.Reader(nil), ""
	if method == http.MethodPost {
		path += "/open"
		body, ct = strings.NewReader("{}"), "application/json"
	}
	resp, err := core.do(ctx, method, path, body, ct)
	if err != nil {
		return engineAnswer{}, 0, err
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	var a engineAnswer
	if resp.StatusCode == http.StatusOK {
		if err := json.Unmarshal(raw, &a); err != nil {
			return a, resp.StatusCode, fmt.Errorf("engine %s: unreadable answer: %w", pkg, err)
		}
		return a, resp.StatusCode, nil
	}
	var e struct {
		Error string `json:"error"`
	}
	_ = json.Unmarshal(raw, &e)
	a.Error = e.Error
	return a, resp.StatusCode, nil
}

// engineBackend returns the Gradio address of an engine, trailing slash
// included. With start it opens the engine and waits for ready; without it
// the engine must already be running.
func engineBackend(ctx context.Context, core Launcher, pkg string, start bool) (string, error) {
	method := http.MethodGet
	if start {
		method = http.MethodPost
	}
	deadline := time.Now().Add(engineReadyWait)
	for {
		a, code, err := engineGet(ctx, core, method, pkg)
		if err != nil {
			return "", err
		}
		switch {
		case code == http.StatusNotFound:
			return "", errNotEngine
		case code != http.StatusOK:
			return "", fmt.Errorf("engine %s: %s", pkg, a.Error)
		}
		switch a.State {
		case "ready":
			return fmt.Sprintf("http://127.0.0.1:%d/%s/", a.PublicPort, pkg), nil
		case "failed", "exited":
			return "", fmt.Errorf("engine %s did not start: %s", pkg, a.Error)
		case "stopped":
			if !start {
				return "", fmt.Errorf("engine %s is not running", pkg)
			}
		}
		if time.Now().After(deadline) {
			return "", fmt.Errorf("engine %s was not ready after %s", pkg, engineReadyWait)
		}
		select {
		case <-ctx.Done():
			return "", ctx.Err()
		case <-time.After(enginePoll):
		}
		method = http.MethodGet // opened once; poll from here
	}
}

// engineFilePrefix is where the file proxy path names an engine:
// /api/gradio-file-proxy/engine/<pkg>/<path in the engine>.
const engineFilePrefix = "engine/"

// engineOwnerPkgs is the set of packages in engineOwners.
func engineOwnerPkgs() map[string]bool {
	out := map[string]bool{}
	for _, p := range engineOwners {
		out[p] = true
	}
	return out
}

// logEngineTail writes the last lines of an engine's output to the launcher
// log after one of its calls failed, and returns them: the engine's own error
// is otherwise only on the token-only control API.
func logEngineTail(ctx context.Context, core Launcher, pkg string) []string {
	resp, err := core.do(ctx, http.MethodGet, "/api/extensions/"+pkg+"/logs?tail=40", nil, "")
	if err != nil {
		return nil
	}
	defer resp.Body.Close()
	var out struct {
		Lines []string `json:"lines"`
	}
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if json.Unmarshal(raw, &out) != nil || len(out.Lines) == 0 {
		return nil
	}
	slog.Warn("engine output after a failed call", "pkg", pkg, "tail", strings.Join(out.Lines, "\n"))
	return out.Lines
}

// pythonErrorLine matches the last line of a Python traceback ("ImportError: ...").
var pythonErrorLine = regexp.MustCompile(`(?:^|\s)((?:[A-Za-z_]\w*\.)*\w*(?:Error|Exception): .+)$`)

// engineErrorMessage is what the page may show of a call the engine rejected: Gradio's own message when it has one
// (a gr.Error), else the exception line of the traceback in the engine's output. Only that one line, cut short; ""
// for a failure that is not the engine rejecting the call.
func engineErrorMessage(err error, tail []string) string {
	var rejected errReject
	if !errors.As(err, &rejected) {
		return ""
	}
	msg, _ := rejected.reason.(string)
	if status, ok := rejected.reason.(*jsjson.Object); ok {
		msg, _ = status.Get("message").(string)
	}
	if msg == "" || msg == "An Unexpected Error Occurred!" {
		msg = ""
		for i := len(tail) - 1; i >= 0; i-- {
			if m := pythonErrorLine.FindStringSubmatch(strings.TrimSpace(tail[i])); m != nil {
				msg = m[1]
				break
			}
		}
	}
	if r := []rune(msg); len(r) > 300 {
		msg = string(r[:300]) + "..."
	}
	return msg
}
