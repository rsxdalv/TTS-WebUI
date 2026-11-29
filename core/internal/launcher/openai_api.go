package launcher

// The OpenAI TTS API front door (internal/openaiapi): a listener of the launcher
// process on the configured host and port. The extension's Python server still
// answers the models that have not moved to their own engines; it listens on an
// internal loopback port that this file picks and hands to Gradio.

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/openaiapi"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform"
	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/appconfig"
	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/extcatalog"
	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/extprocs"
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
func mountOpenAIAPI(mux *http.ServeMux, p platform.Platform, cfg *appconfig.Store, token string, cat *extcatalog.Store, procs *extprocs.Manager, ffmpeg func() string) (*openaiapi.Server, string, error) {
	port, err := freePort()
	if err != nil {
		return nil, "", fmt.Errorf("allocating the OpenAI API legacy port: %w", err)
	}
	env := commandEnv(p)
	srv := openaiapi.New(openaiapi.Options{
		Config:     cfg,
		LegacyAddr: net.JoinHostPort("127.0.0.1", strconv.Itoa(port)),
		Engines:    engineAPI{cat: cat, procs: procs},
		FFmpeg:     ffmpeg,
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

// engineAPI answers the listener's questions about engine processes from the
// extension catalog (the entry's "openai_model" names the model it serves) and the
// process manager. An engine serves a model through the harness: it registers with
// the listener at the OPENAI_PROXY_HOST it is started with.
type engineAPI struct {
	cat   *extcatalog.Store
	procs *extprocs.Manager
}

// engineWait is how long a request waits for an engine's process to be ready.
const engineWait = 5 * time.Minute

func (e engineAPI) PackageFor(model string) string {
	for _, x := range e.cat.Interface() {
		if x.Str("proxy") == "native" && x.Str("openai_model") == model {
			return x.Str("package_name")
		}
	}
	return ""
}

func (e engineAPI) Models() []string {
	installed := map[string]bool{}
	if list, err := e.cat.Engines(); err == nil {
		for _, en := range list {
			installed[en.Package] = true
		}
	}
	var out []string
	for _, x := range e.cat.Interface() {
		if m := x.Str("openai_model"); m != "" && x.Str("proxy") == "native" && installed[x.Str("package_name")] {
			out = append(out, m)
		}
	}
	return out
}

// Ensure starts the engine's default process (the one of its ui_stage: the shim for lite and custom, which falls
// back to Gradio when it fails to start) and waits until a process of the package is ready. Either serves the API:
// both run the extension's own tab function, which is where an engine registers its model.
func (e engineAPI) Ensure(ctx context.Context, pkg, proxyHost string) error {
	if _, err := e.cat.Engine(pkg); err != nil {
		if errors.Is(err, extcatalog.ErrNotInstalled) {
			return fmt.Errorf("the engine %s is not installed: install it on the Extensions page", pkg)
		}
		return err
	}
	if _, err := e.procs.StartDefault(ctx, pkg, e.cat.UIStage(pkg), extprocs.StartRequest{OpenAIProxyHost: proxyHost}); err != nil {
		return fmt.Errorf("starting the engine %s: %w", pkg, err)
	}
	ctx, cancel := context.WithTimeout(ctx, engineWait)
	defer cancel()
	tick := time.NewTicker(250 * time.Millisecond)
	defer tick.Stop()
	var idleSince time.Time // since when nothing of the package starts or runs
	for {
		found, active := false, false
		var failure string
		for _, st := range e.procs.List() {
			if st.Package != pkg {
				continue
			}
			found = true
			switch st.State {
			case extprocs.StateReady:
				return nil
			case extprocs.StateStarting:
				active = true
			case extprocs.StateFailed, extprocs.StateExited:
				if failure == "" || st.Variant == "" {
					failure = st.Error
				}
			}
		}
		if !found {
			return fmt.Errorf("the engine %s is not running", pkg)
		}
		if active {
			idleSince = time.Time{}
		} else {
			// Every process failed. A shim that failed as the default is followed by the Gradio engine, which is
			// started a moment later: wait a few seconds for it, not for ever if it cannot start.
			if idleSince.IsZero() {
				idleSince = time.Now()
			}
			if e.procs.Fallback(pkg) == "" || time.Since(idleSince) > 10*time.Second {
				return fmt.Errorf("the engine %s did not start: %s", pkg, failure)
			}
		}
		select {
		case <-ctx.Done():
			return fmt.Errorf("the engine %s did not become ready in time", pkg)
		case <-tick.C:
		}
	}
}
