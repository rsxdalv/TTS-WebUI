package launcher

// "Start with the app" for own-venv engines. The Gradio host used to do this when it
// built its tabs (tts_webui/extensions_loader); it builds none now, so the core
// does it when the app starts, whether or not there is a Gradio host.

import (
	"context"
	"fmt"
	"log/slog"

	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/extcatalog"
	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/extprocs"
)

// autostartCatalog is what autostart needs from the extension catalog.
type autostartCatalog interface {
	Interface() []*extcatalog.Obj
	Resolve(kind, class string) (extcatalog.Resolved, error)
	UIStage(pkg string) string
}

// engineStarter is the process manager's way to start an engine's default process.
type engineStarter interface {
	StartDefault(ctx context.Context, pkg, stage string, req extprocs.StartRequest) (extprocs.StartResult, error)
}

// autostartEngines starts every extension that runs in its own venv and is
// enabled, installed and set to autostart (config.json "autostart"). It starts the
// engine's default process, the one its page opens, and returns right after the
// spawns: an engine becoming ready is not waited for. proxyHost is the OpenAI API
// listener's address when it runs ("" otherwise), where the engines register. It
// returns the packages it started. A failure is logged and does not stop the rest.
func autostartEngines(ctx context.Context, cat autostartCatalog, procs engineStarter, proxyHost string, logf func(string, ...any)) []string {
	var classes []string
	seen := map[string]bool{}
	for _, x := range cat.Interface() {
		if c := x.Str("extension_class"); c != "" && !seen[c] {
			seen[c] = true
			classes = append(classes, c)
		}
	}
	var started []string
	for _, class := range classes {
		res, err := cat.Resolve("interface", class)
		if err != nil {
			logf("autostart: cannot list %s: %v", class, err)
			continue
		}
		for _, e := range res.Extensions {
			if ctx.Err() != nil {
				return started
			}
			if e.Proxy != "native" || !e.Enabled || !e.Installed || !e.Autostart {
				continue
			}
			if _, err := procs.StartDefault(ctx, e.PackageName, cat.UIStage(e.PackageName), extprocs.StartRequest{OpenAIProxyHost: proxyHost}); err != nil {
				logf("autostart: could not start %s: %v", e.Name, err)
				continue
			}
			logf("autostart: %s", e.Name)
			started = append(started, e.PackageName)
		}
	}
	return started
}

// autostartLogf logs through slog, as the rest of the launcher does.
func autostartLogf(f string, a ...any) { slog.Info(fmt.Sprintf(f, a...)) }
