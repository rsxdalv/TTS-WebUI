package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/bundle"
	"github.com/rsxdalv/TTS-WebUI/core/internal/launcher"
	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
	"github.com/rsxdalv/TTS-WebUI/core/internal/server"
	"github.com/rsxdalv/TTS-WebUI/core/internal/userfolders"
)

// errRestart is returned by runLaunch when the page asked for a restart.
var errRestart = errors.New("restart requested")

func runLaunch(ctx context.Context, args []string) error {
	fs := flag.NewFlagSet("tts-webui", flag.ContinueOnError)
	rootDir := fs.String("root", "", `install root directory (default: the binary's folder; %LOCALAPPDATA%\TTS-WebUI for a winget install)`)
	port := fs.Int("port", 0, "the control port: where the launcher and the privileged pages are (0: proxy.control_port of config.json, 7999)")
	noBrowser := fs.Bool("no-browser", false, "do not open the browser automatically")
	share := fs.Bool("share", false, "ignored: there is no Gradio to share (kept so old start scripts still run)")
	docker := fs.Bool("docker", false, "listen on 0.0.0.0:7770 for a container (router on 0.0.0.0:7770)")
	start := fs.Bool("start", false, "start the app as soon as the launcher is up, without opening the launcher page (the default for a downloaded install; this also starts it in a folder that is not downloaded yet)")
	systemPython := fs.Bool("system-python", false, "run python, npm and uv from PATH (Docker, Colab)")
	noReact := fs.Bool("no-react", false, "leave the React UI out (no build, no front on port 3000)")
	dev := fs.Bool("dev", false, "development: the React UI's pages come from a Vite dev server (TTS_FRONTEND_DEV_URL, default http://127.0.0.1:3002; npm run dev in frontend/) instead of frontend/out")
	noAutostart := fs.Bool("no-autostart", false, "do not start the app when the launcher starts: only the launcher page opens, and the app starts from it (a downloaded install starts the app by itself otherwise)")
	if err := fs.Parse(args); err != nil {
		return err
	}

	var root paths.Root
	var err error
	if *rootDir != "" {
		root, err = paths.New(*rootDir)
		if err != nil {
			return fmt.Errorf("invalid root %q: %w", *rootDir, err)
		}
	} else {
		var unused []string
		root, unused, err = paths.Default(bundle.Payload() != nil)
		if err != nil {
			return fmt.Errorf("detecting install root: %w", err)
		}
		if exe, err := os.Executable(); err == nil && root.Dir() != filepath.Dir(exe) {
			slog.Info(fmt.Sprintf("installing into %s (to use another folder: tts-webui --root FOLDER)", root.Dir()))
		}
		// The folder of a winget install is not there before the first run.
		if err := os.MkdirAll(root.Dir(), 0o755); err != nil {
			return fmt.Errorf("creating install root: %w", err)
		}
		for _, dir := range unused {
			slog.Warn(fmt.Sprintf(`there is an install in %s, but this one uses %s. To use the other one: tts-webui --root "%s"`, dir, root.Dir(), dir))
		}
	}

	// An install in AppData is out of sight, so its audio goes to Music. This
	// goes by the folder, not by how it was chosen: the MSI's shortcuts name it
	// with --root.
	if strings.EqualFold(root.Dir(), paths.AppDataDir()) {
		linkUserFolders(root)
	}

	controlPort := *port
	if controlPort == 0 {
		controlPort = launcher.ControlPort(root.Dir())
	}
	srv, err := server.New(controlPort)
	if err != nil {
		return fmt.Errorf("creating server: %w", err)
	}

	opts := []launcher.Option{launcher.WithLauncherPort(controlPort)}
	if *noBrowser {
		opts = append(opts, launcher.WithNoBrowser())
	}
	if *share {
		slog.Warn("--share is ignored: there is no Gradio server any more")
	}
	if *docker {
		opts = append(opts, launcher.WithDocker())
	}
	if *noReact {
		opts = append(opts, launcher.WithNoReact())
	}
	if *systemPython {
		opts = append(opts, launcher.WithSystemPython())
	}
	if *dev {
		devURL := os.Getenv("TTS_FRONTEND_DEV_URL")
		if devURL == "" {
			devURL = "http://127.0.0.1:3002"
		}
		opts = append(opts, launcher.WithDev(devURL))
		slog.Info("dev mode: the React UI's pages come from " + devURL + " (run npm run dev in frontend/)")
	}
	if payload := bundle.Payload(); payload != nil {
		opts = append(opts, launcher.WithBundle(payload))
	}
	l := launcher.New(root, opts...)
	l.CleanupOrphans()
	// A release binary writes the app's files into the install folder before
	// anything looks for them: on the first run, and after the binary changed.
	if err := l.UnpackBundle(ctx); err != nil {
		return fmt.Errorf("unpacking the app into %s: %w", root.Dir(), err)
	}
	l.Register(srv)
	startApp := autoStartApp(*start, *noAutostart, *dev, l.Downloaded())

	// The one listener of the launcher: the control port, with the React UI and
	// the launcher's API on it (port 7700 and the launcher's own page are gone).
	ctl, err := l.StartControl(srv, controlPort)
	if err != nil {
		return fmt.Errorf("starting the control port %d (is another TTS WebUI running?): %w", controlPort, err)
	}
	defer ctl.Close()

	launchURL := "http://" + srv.Addr()
	slog.Info("launcher started: the control port", "url", launchURL, "root", root.Dir())
	fmt.Println(launchURL)

	// When the app starts with the launcher it is the point: it opens its own tab
	// (config.json inbrowser), so the launcher page stays closed.
	if !*noBrowser && !startApp {
		if err := launcher.OpenBrowser(launchURL); err != nil {
			slog.Warn("could not open browser", "err", err)
		}
	}

	if startApp {
		go func() {
			if err := l.StartApp(ctx, os.Stdout); err != nil {
				slog.Error("starting the app failed", "err", err)
			}
		}()
	}

	// The frontend starts with the launcher. Starting the app has already started it,
	// and --no-react has no frontend.
	if !startApp && !*noReact && !*noAutostart {
		go func() {
			if err := l.StartFrontend(ctx); err != nil {
				slog.Error("starting the frontend failed (use Launch frontend on the launcher page to see why)", "err", err)
			}
		}()
	}

	select {
	case <-l.RestartRequested():
		slog.Info("launcher restarting: stopping the app")
		l.Shutdown()
		ctl.Close() // drop open connections too: a page must reach the new launcher
		return errRestart
	case <-ctx.Done():
		slog.Info("launcher exiting: stopping the app")
		done := make(chan struct{})
		go func() {
			l.Shutdown()
			close(done)
		}()
		select {
		case <-done:
		case <-time.After(20 * time.Second):
			slog.Warn("the app did not stop within 20 s; exiting anyway")
		}
		return nil
	}
}

// autoStartApp is whether the launcher starts the whole app (router, engines marked
// to autostart, the OpenAI API) as soon as it is up. --start says so. Otherwise a
// downloaded install does it by itself, so running tts-webui.exe is enough; an
// install that is not downloaded yet opens the launcher page, where the download
// is. --no-autostart keeps the app for the launcher page, and --dev (air, the
// frontend's dev server) keeps the development loop to the frontend alone.
func autoStartApp(start, noAutostart, dev, downloaded bool) bool {
	if start {
		return true
	}
	return !noAutostart && !dev && downloaded
}

// linkUserFolders puts the user's audio in the Music folder, before anything
// writes into the install folder. Nothing here stops the launcher.
func linkUserFolders(root paths.Root) {
	dir, err := userfolders.Dir()
	if err == nil {
		err = userfolders.Link(root.Dir(), dir)
	}
	if err != nil {
		slog.Warn("could not put all audio folders in the user's folder", "error", err)
		return
	}
	// An outputs folder that was already there stays where it is.
	if to, err := os.Readlink(filepath.Join(root.Dir(), "outputs")); err == nil {
		slog.Info("generated audio goes to " + filepath.Dir(to))
	}
}
