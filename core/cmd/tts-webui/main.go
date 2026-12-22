// Command tts-webui sets up and runs TTS WebUI. It serves a local setup page,
// runs the install steps, then starts and stops the app.
//
//	tts-webui [launch] [--root DIR] [--port N] [--no-browser] [--share] [--docker]
//	          [--start] [--system-python] [--no-react] [--no-autostart] [--dev]
//	tts-webui mcp [--backend URL] [--http ADDR]
//	tts-webui remove-engines [--root DIR] [--yes]
//	tts-webui basic-pitch ...   (run by the onnx platform: audio to MIDI)
//	tts-webui --version
package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/signal"
	"syscall"

	"github.com/rsxdalv/TTS-WebUI/core/internal/launcher"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/basicpitch"
	"github.com/rsxdalv/TTS-WebUI/core/internal/version"
)

func main() {
	args := os.Args[1:]
	if len(args) > 0 && (args[0] == "--version" || args[0] == "-version") {
		fmt.Printf("tts-webui %s\n", version.String())
		return
	}
	// The onnx platform runs this executable for Basic Pitch; it is not a launch, so it
	// comes before an update is switched to.
	if len(args) > 0 && args[0] == basicpitch.Command {
		if err := basicpitch.Main(args[1:]); err != nil {
			fmt.Fprintf(os.Stderr, "tts-webui %s: %v\n", basicpitch.Command, err)
			os.Exit(1)
		}
		return
	}
	// An update leaves the new launcher as <exe>.new; switch to it first.
	if handled, code, err := launcher.SwapPendingBinary(args); err != nil {
		fmt.Fprintf(os.Stderr, "tts-webui: could not switch to the downloaded launcher (%v); running the old one\n", err)
	} else if handled {
		os.Exit(code)
	}
	if len(args) > 0 && args[0] == "mcp" {
		ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
		defer stop()
		if err := runMCP(ctx, args[1:]); err != nil {
			fmt.Fprintf(os.Stderr, "tts-webui mcp: %v\n", err)
			os.Exit(1)
		}
		return
	}
	if len(args) > 0 && args[0] == "remove-engines" {
		dialog, err := runRemoveEngines(args[1:], os.Stdin, os.Stdout)
		if err != nil {
			fmt.Fprintf(os.Stderr, "tts-webui remove-engines: %v\n", err)
		}
		if !dialog { // started from the Start menu: keep the result readable
			pauseIfOwnConsole()
		}
		if err != nil {
			os.Exit(1)
		}
		return
	}
	if len(args) > 0 && args[0] == "launch" { // accepted for compatibility
		args = args[1:]
	}

	// Ctrl+C, a closed terminal (SIGHUP) and SIGTERM all stop the app before
	// the launcher exits. SIGKILL cannot be caught; the next launcher sweeps.
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM, syscall.SIGHUP)
	defer stop()
	for {
		err := runLaunch(ctx, args)
		if errors.Is(err, errRestart) {
			// The listener is closed. An update leaves the new program as <exe>.new:
			// run it in place of this one; with none, start again in this process.
			if handled, code, serr := launcher.SwapPendingBinary(args); serr != nil {
				fmt.Fprintf(os.Stderr, "tts-webui: could not switch to the downloaded launcher (%v); restarting the old one\n", serr)
			} else if handled {
				os.Exit(code)
			}
			continue
		}
		if err != nil {
			fmt.Fprintf(os.Stderr, "tts-webui: %v\n", err)
			pauseIfOwnConsole()
			os.Exit(1)
		}
		return
	}
}
