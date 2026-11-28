package launcher

// The OpenAI TTS API front door (internal/openaiapi): a listener of the launcher
// process on the configured host and port. The extension's Python server still
// answers the models that have not moved to their own engines; it listens on an
// internal loopback port that this file picks and hands to Gradio.

import (
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"strconv"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/openaiapi"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform"
	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/appconfig"
)

// legacyPortEnv tells the Gradio host where to start the extension's Python
// server (tts_webui/gradio/all_tabs.py); without it Python uses the public port.
const legacyPortEnv = "TTS_OPENAI_API_LEGACY_PORT"

// envValue reads a variable from an environment list ("K=V"). Names are
// compared without regard to case, as Windows does.
func envValue(env []string, key string) string {
	for i := len(env) - 1; i >= 0; i-- {
		if k, v, ok := strings.Cut(env[i], "="); ok && strings.EqualFold(k, key) {
			return v
		}
	}
	return ""
}

// mountOpenAIAPI makes the listener (not started), mounts its control API on mux
// and returns the Gradio environment entry that names the internal port.
func mountOpenAIAPI(mux *http.ServeMux, p platform.Platform, cfg *appconfig.Store, token string) (*openaiapi.Server, string, error) {
	port, err := freePort()
	if err != nil {
		return nil, "", fmt.Errorf("allocating the OpenAI API legacy port: %w", err)
	}
	env := commandEnv(p)
	srv := openaiapi.New(openaiapi.Options{
		Config:     cfg,
		LegacyAddr: net.JoinHostPort("127.0.0.1", strconv.Itoa(port)),
		Lookup:     func(k string) string { return envValue(env, k) },
		Logf:       func(f string, a ...any) { slog.Info(fmt.Sprintf(f, a...)) },
	})
	mux.Handle(openaiapi.Prefix, srv.Handler(token))
	return srv, legacyPortEnv + "=" + strconv.Itoa(port), nil
}

// startOpenAIAPIIfWanted starts the listener when auto_start or
// AUTO_ACTIVATE_OPENAI_API=1 asks for it, as the extension did at Gradio start.
func startOpenAIAPIIfWanted(srv *openaiapi.Server) {
	if srv == nil || !srv.WantsAutoStart() {
		return
	}
	if _, err := srv.Start(); err != nil {
		slog.Warn("openai api: " + err.Error())
	}
}
