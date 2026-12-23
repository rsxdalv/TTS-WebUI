package launcher

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"github.com/rsxdalv/TTS-WebUI/core/internal/audioenc"
	"github.com/rsxdalv/TTS-WebUI/core/internal/cloud/minimax"
	"github.com/rsxdalv/TTS-WebUI/core/internal/openaiapi"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/audiocpp"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/openai"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/uv"
	"log/slog"
	"net"
	"net/http"
	"os"
	"sync"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/appconfig"
	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/appenv"
	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/engines"
	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/extcatalog"
	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/extprocs"
	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/history"
	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/logview"
	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/piplist"
	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/router"
	"github.com/rsxdalv/TTS-WebUI/core/internal/vramsrc"
)

// serverPy is the Go side of one app run: the router on the public port, the
// extension processes, and the control API the React server and the engines call.
type serverPy struct {
	root string // install folder, the key in runningEngines
	rt   *router.Router
	mgr  *extprocs.Manager
	ctl  *http.Server
	oai  *openaiapi.Server // the OpenAI TTS API listener, nil when not made

	// publicAddr is where the router listens (the address users open).
	publicAddr         string
	coreURL, coreToken string

	stopRouter context.CancelFunc
	idleStop   chan struct{} // closed on close: ends the idle-stop loop
	routerDone chan struct{}
	closeOnce  sync.Once

	// the "Start with the app" pass: Close ends it and waits, so it neither starts an engine nor touches the
	// install folder after the engines are stopped
	stopAutostart context.CancelFunc
	autostartDone chan struct{}
}

// startServerPy reads the public host and port (config.json, .env, .env.user)
// and starts the Go side on them. p is the platform the engines run on; its
// command environment is what the launcher gives every engine. The environment
// the engines get is that plus .env and .env.user.
func startServerPy(root paths.Root, p platform.Platform, flags appenv.Flags, opts ...serverPyOpt) (*serverPy, error) {
	baseEnv := commandEnv(p)
	// Startup prep: output folders, a default .env when missing, then .env and
	// .env.user on top of the launcher env.
	if err := appenv.EnsureFolders(root.Dir()); err != nil {
		return nil, fmt.Errorf("creating outputs/favorites: %w", err)
	}
	if created, err := appenv.EnsureEnv(root.Dir(), baseEnv); err != nil {
		return nil, fmt.Errorf("writing .env: %w", err)
	} else if created {
		slog.Info("serverpy: .env not found, created the default")
	}
	rep, err := appenv.LoadEnvReport(root.Dir(), baseEnv)
	if err != nil {
		return nil, fmt.Errorf("reading .env: %w", err)
	}
	for _, w := range rep.Warnings {
		slog.Warn("serverpy: " + w)
	}
	plan, err := appenv.Plan(root.Dir(), rep.Env, flags)
	if err != nil {
		return nil, err
	}
	// rep.Env (launcher env + .env + .env.user) is what the engines run with.
	return startServerPyOn(root, plan.Host, plan.PublicPort, p.WithEnv(rep.Env), flags, opts...)
}

// serverPyOpt tunes startServerPyOn.
type serverPyOpt func(*serverPyOpts)

type serverPyOpts struct {
	// frontInRouter leaves "/" of the public port to the React UI, which the
	// supervisor mounts on the router. Without it "/" is a page that points at
	// the React port.
	frontInRouter bool
	// bindAll makes the router listen on every interface when the configured host
	// is loopback or empty (LAN mode). A host the user set to a specific address
	// stays as it is.
	bindAll bool
	// fetchCatalog fetches the extension catalog's files from GitHub at start when the last fetch is a day old or
	// there was none (extcatalog.RefreshIfStale). Off in tests, which must not reach the network.
	fetchCatalog bool
}

// withCatalogFetch is the option for serverPyOpts.fetchCatalog.
func withCatalogFetch() serverPyOpt {
	return func(o *serverPyOpts) { o.fetchCatalog = true }
}

// withBindAll is the option for serverPyOpts.bindAll.
func withBindAll() serverPyOpt {
	return func(o *serverPyOpts) { o.bindAll = true }
}

func loopbackOrEmpty(host string) bool {
	switch host {
	case "", "127.0.0.1", "localhost", "::1", "[::1]":
		return true
	}
	return false
}

// withFrontInRouter is the option for serverPyOpts.frontInRouter.
func withFrontInRouter() serverPyOpt {
	return func(o *serverPyOpts) { o.frontInRouter = true }
}

// startServerPyOn starts the router on host:publicPort and the control API on a
// loopback port.
func startServerPyOn(root paths.Root, host string, publicPort int, p platform.Platform, flags appenv.Flags, opts ...serverPyOpt) (*serverPy, error) {
	var so serverPyOpts
	for _, f := range opts {
		f(&so)
	}
	if so.bindAll && loopbackOrEmpty(host) {
		host = "0.0.0.0"
	}
	token, err := newCoreToken()
	if err != nil {
		return nil, err
	}

	// "/" of the public port belongs to the React UI, mounted by the supervisor.
	// While it is not running, "/" says so; in the two-port layout it points at
	// the React port. The port stays open either way: engine pages and the
	// extension pages use it.
	home := frontOnOtherPortPage()
	if so.frontInRouter {
		home = frontStoppedPage()
	}
	rt := router.New(router.Options{Token: token, Home: home})
	// Bind before anything starts, so a running app on the same port is an error
	// here.
	pub, err := router.Listen(host, publicPort)
	if err != nil {
		return nil, fmt.Errorf("port %d is in use (is another TTS WebUI running?): %w", publicPort, err)
	}
	// ssl_certfile and ssl_keyfile of config.json: the router serves HTTPS.
	if cfg, err := appenv.LoadConfig(root.Dir()); err == nil {
		tlsLn, err := tlsListener(pub, cfg.SSL)
		if err != nil {
			_ = pub.Close()
			return nil, err
		}
		pub = tlsLn
	}
	ctlLn, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		_ = pub.Close()
		return nil, fmt.Errorf("control API: %w", err)
	}

	// config.json (see appconfig): one Store serves the control API's document and
	// single-setting operations, so those changes share a mutex. It is not the
	// only user of the file: the launcher's Extensions page has its own Store, and
	// Python reads the file itself, writing the default when it is missing.
	cfg := appconfig.New(appconfig.Options{
		Root: root.Dir(), Token: token,
		Logf: func(f string, a ...any) { slog.Info(fmt.Sprintf(f, a...)) },
	})
	// Extension lists, which extensions load, pip/uv installs (see extcatalog).
	pip := piplist.New(piplist.Options{
		Root: root.Dir(), Token: token,
		Platform: p,
		Logf:     func(f string, a ...any) { slog.Info(fmt.Sprintf(f, a...)) },
	})
	var mgr *extprocs.Manager
	ext := extcatalog.New(extcatalog.Options{
		Root: root.Dir(), Token: token, Config: cfg, Pip: pip,
		Platform: p, UV: uv.New(uv.Options{Root: root}), AudioCpp: audiocpp.New(audiocpp.Options{Root: root}), ONNX: onnx.New(onnx.Options{Root: root}),
		StopEngine: func(pkg string) bool { return mgr.StopIfRunning(pkg) },
		Logf:       func(f string, a ...any) { slog.Info(fmt.Sprintf(f, a...)) },
	})

	if so.fetchCatalog {
		go func() {
			ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
			defer cancel()
			ext.RefreshIfStale(ctx, 24*time.Hour)
		}()
	}

	mgr = extprocs.New(extprocs.Options{
		Root:     root,
		Platform: p,
		// Extension processes get no control token, so they receive the
		// resolved decorators instead of asking for them.
		ExtraEnv:   ext.DecoratorEnv,
		PackageEnv: ext.EngineEnv,
		Routes:     rt,
		Token:      token,
		Logf:       func(f string, a ...any) { slog.Info(fmt.Sprintf(f, a...)) },
		// D31. Idle stop is off unless asked for; the cap is a soft default.
		IdleTimeout: engineIdleTimeout(os.Getenv),
		MaxRunning:  engineMaxRunning(os.Getenv),
	})
	rt.SetActivity(mgr.Activity)
	// Whose GPU memory is whose: every running extension is a Python process.
	vramsrc.Set("extensions", func() []vramsrc.Source {
		var out []vramsrc.Source
		for _, st := range mgr.List() {
			if st.Pid > 0 && (st.State == extprocs.StateStarting || st.State == extprocs.StateReady) {
				out = append(out, vramsrc.Source{Package: st.Package, Name: extensionShortName(st.Package), Platform: "PyTorch", PID: st.Pid, Variant: st.Variant})
			}
		}
		return out
	})
	idleStop := make(chan struct{})
	go mgr.RunIdleStop(30*time.Second, idleStop)
	// The launcher's Extensions page removes engines too, with its own store.
	runningEngines.Store(root.Dir(), mgr)

	mux := http.NewServeMux()
	mux.Handle("/api/routes", rt.ControlHandler())
	mux.Handle(appconfig.Path, cfg.Handler())
	mux.Handle(appconfig.OpsPrefix, cfg.OpsHandler())
	// The History pages' actions on saved generations: Go does the filesystem work (see history).
	mux.Handle(history.Prefix, history.New(history.Options{
		Root: root.Dir(), Token: token,
		Logf: func(f string, a ...any) { slog.Info(fmt.Sprintf(f, a...)) },
	}).Handler())
	mux.Handle(extcatalog.Prefix, ext.Handler())
	// The Installed pages' list for the normal port, read only (see ext_list_core.go).
	mux.Handle("GET "+coreExtListPath, coreExtList(&extHost{root: root, cfg: cfg, cat: ext, platform: p}, token))
	// flac and Opus for the speech API, mp3 and aac through ffmpeg (a WAV in, the encoded file out; see audioenc).
	mux.Handle(audioenc.Prefix, audioenc.Handler(audioenc.Options{
		Token:  token,
		FFmpeg: func() string { return audioenc.FindFFmpeg(root.Dir()) },
		Logf:   func(f string, a ...any) { slog.Info(fmt.Sprintf(f, a...)) },
	}))
	onnxAPI := onnx.New(onnx.Options{Root: root})
	// The OpenAI TTS API listener (started on demand or by auto_start; see openai_api.go).
	oai := mountOpenAIAPI(mux, p, cfg, token, ext, mgr, openaiapi.PresetsFile(root.Dir()), func() string { return audioenc.FindFFmpeg(root.Dir()) }, transcribers{audioCppSTT{root}, onnxSTT{onnxAPI}}, onnxSpeaker{onnxAPI})
	// The Model Location settings rewrite .env here; extcatalog saves model locations too (see appenv).
	mux.Handle(appenv.APIPrefix, appenv.NewAPI(appenv.APIOptions{
		Root: root.Dir(), Token: token,
		Logf: func(f string, a ...any) { slog.Info(fmt.Sprintf(f, a...)) },
	}).Handler())
	// pip list of the main env (see piplist).
	mux.Handle(piplist.Path, pip.Handler())
	// Log Viewer: list, read, search and delete installer_scripts/logs (see logview).
	mux.Handle(logview.Prefix, logview.New(logview.Options{
		Root: root.Dir(), Token: token,
		Logf: func(f string, a ...any) { slog.Info(fmt.Sprintf(f, a...)) },
	}).Handler())
	// The React UI asks where the launcher listens.
	mux.Handle(launcherInfoPath, launcherInfoHandler(token, root.Dir()))
	// The Vite engine page starts an installed own-venv engine on open (D31).
	mux.Handle(engines.Prefix, engines.New(engines.Options{
		Cat: ext, Procs: mgr, Token: token, PublicPort: tcpPort(pub.Addr()),
		// An engine opened from its page registers with the OpenAI API when that runs.
		ProxyHost: oai.ProxyHost,
	}))
	// The openai platform: named remote endpoints, keys kept by Go (see platform/openai).
	mux.Handle(openai.Prefix, openai.NewHandler(openai.NewClient(openai.Options{
		Store: openai.NewStore(root.Dir()), Root: root.Dir(),
		Logf: func(f string, a ...any) { slog.Info(fmt.Sprintf(f, a...)) },
	}), token))
	// MiniMax Cloud TTS: one HTTPS call, the key kept by Go (see cloud/minimax).
	mux.Handle(minimax.Prefix, minimax.NewHandler(minimax.NewClient(minimax.Options{
		Store: minimax.NewStore(root.Dir(), nil), Root: root.Dir(),
		Logf: func(f string, a ...any) { slog.Info(fmt.Sprintf(f, a...)) },
	}), token))
	// The onnx platform: a local engine run by a pinned native runtime, no Python.
	mux.Handle(onnx.Prefix, onnx.NewHandler(onnx.New(onnx.Options{Root: root}), token,
		func(f string, a ...any) { slog.Info(fmt.Sprintf(f, a...)) }))
	// The audiocpp platform: the audio.cpp server and its models (see platform/audiocpp).
	mux.Handle(audiocpp.Prefix, audiocpp.NewHandler(root, token, func(f string, a ...any) { slog.Info(fmt.Sprintf(f, a...)) }))
	vramsrc.Set("audiocpp", func() []vramsrc.Source {
		in := audiocpp.ServerFor(root).Info()
		if !in.Running {
			return nil
		}
		return []vramsrc.Source{{Package: audiocpp.Name, Name: "audio.cpp", Platform: "audio.cpp", PID: in.Pid}}
	})
	mux.Handle("/api/extensions", mgr.Handler())
	mux.Handle("/api/extensions/", mgr.Handler())
	ctl := &http.Server{Handler: mux, ReadHeaderTimeout: 10 * time.Second}

	ctx, cancel := context.WithCancel(context.Background())
	sp := &serverPy{
		root:       root.Dir(),
		rt:         rt,
		mgr:        mgr,
		ctl:        ctl,
		oai:        oai,
		publicAddr: pub.Addr().String(),
		coreURL:    "http://" + ctlLn.Addr().String(),
		coreToken:  token,
		stopRouter: cancel,
		idleStop:   idleStop,
		routerDone: make(chan struct{}),
	}
	go func() {
		defer close(sp.routerDone)
		if err := rt.ServeListener(ctx, pub); err != nil && !errors.Is(err, http.ErrServerClosed) {
			slog.Warn("serverpy router: " + err.Error())
		}
	}()
	go func() { _ = ctl.Serve(ctlLn) }()
	startOpenAIAPIIfWanted(oai)
	// "Start with the app".
	autoCtx, stopAutostart := context.WithCancel(ctx)
	sp.stopAutostart, sp.autostartDone = stopAutostart, make(chan struct{})
	go func() {
		defer close(sp.autostartDone)
		autostartEngines(autoCtx, ext, mgr, oai.ProxyHost(), autostartLogf)
	}()
	slog.Info(fmt.Sprintf("serverpy: router on %s", sp.publicAddr))
	return sp, nil
}

// Close stops the extensions Go started, then the router and the control API.
// It is safe to call more than once and from several goroutines.
func (sp *serverPy) Close() {
	sp.closeOnce.Do(func() {
		close(sp.idleStop)
		sp.stopAutostart()
		select {
		case <-sp.autostartDone:
		case <-time.After(5 * time.Second):
			slog.Warn("serverpy: the autostart of engines did not end in time")
		}
		if sp.oai != nil {
			sp.oai.Stop()
		}
		sp.mgr.StopAll()
		if r, err := paths.New(sp.root); err == nil {
			audiocpp.ServerFor(r).Stop()
		}
		runningEngines.CompareAndDelete(sp.root, sp.mgr)
		sp.stopRouter()
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = sp.ctl.Shutdown(ctx)
		<-sp.routerDone
	})
}

// newCoreToken is the shared secret between the Go side and its callers.
func newCoreToken() (string, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", fmt.Errorf("generating the core token: %w", err)
	}
	return hex.EncodeToString(b), nil
}

// commandEnv is the environment the platform gives a command.
func commandEnv(p platform.Platform) []string {
	c, err := p.Command(nil, []string{"python"})
	if err != nil {
		return os.Environ()
	}
	return c.Env
}

// tcpPort is the port of a TCP address, 0 for any other kind.
func tcpPort(a net.Addr) int {
	if t, ok := a.(*net.TCPAddr); ok {
		return t.Port
	}
	return 0
}

// runningEngines maps an install folder to the extension process manager of the
// app running on it. The launcher's Extensions page has its own catalog store,
// which uses this to stop an engine before removing its venv.
var runningEngines sync.Map // string -> *extprocs.Manager

// stopRunningEngine stops pkg in the app running on root, if there is one.
func stopRunningEngine(root, pkg string) bool {
	if m, ok := runningEngines.Load(root); ok {
		return m.(*extprocs.Manager).StopIfRunning(pkg)
	}
	return false
}
