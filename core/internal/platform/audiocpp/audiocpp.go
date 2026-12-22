// Package audiocpp is the audiocpp platform: the audio.cpp server binary, pinned and
// checksummed, and its models as catalog entries. All inference is out of process (D2 in
// documentation/core-rewrite/DECISIONS.md) and nothing here is Python. Everything it installs
// is under platforms/audiocpp/ in the install folder and goes away by deleting it:
//
//	bin/                  the release's files (audiocpp_server, its DLLs)
//	platform.json         written last: no file, not installed
//	runtime-removed.json  left by RemoveRuntime, read by RestoreRuntime
//	models/<dir>/         one folder per model (model.json written last)
//	server/               the generated server.json
//
// [Platform] installs and removes the runtime and the models, [Server] runs the one
// audiocpp_server of an install folder and [Handler] is the control API. The browser reaches
// it through react_ui_backend/core_audiocpp.go. Generated clips are saved by openai.SaveClip
// in the outputs/ layout History reads.
//
// Installing is done on the Extensions pages: a platform row for audio.cpp and one card per
// model. The build ([Row]) is chosen then and sent as audiocpp_row (cpu, vulkan or cuda; none
// keeps the installed build, or cpu). The platform is installed before a model, and extcatalog refuses to remove it
// while a model needs it. The page is frontend/src/pages/audiocpp.tsx: /audiocpp lists the
// installed models, /audiocpp/<id> generates. It has not been tried from another machine.
//
// Models of task "vc" (voice conversion) and "sep" (stem separation) take audio in, not text:
// [Server.Process] and POST process run them (what audio.cpp's server wants and answers for
// them, and what was not verified, is in audiotask.go).
//
// The searcher over every model audio.cpp knows is the subpackage modelsearch.
package audiocpp

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/espeak"
)

// Name is the platform's name.
const Name = "audiocpp"

// Options configure the platform.
type Options struct {
	Root paths.Root
	// Row is the build to install (RowCPU, RowVulkan or RowCUDA). Once installed it is read
	// from platform.json.
	Row string
	// Env (KEY=VALUE) is added to the server's environment.
	Env []string
	// Archive replaces the pinned archive and Models the pinned model list (tests
	// serve fake ones).
	Archive *Archive
	Models  []Model
	Client  *http.Client
	// GOOS and GOARCH default to the running machine.
	GOOS, GOARCH string
	// EspeakArchive replaces the pin of the shared eSpeak (tests serve a fake one).
	EspeakArchive *espeak.Archive
	// Engine is the audio.cpp the server is, when it is not the pinned release: EngineMain for a
	// build of audio.cpp's main branch (magenta.go). Tests and a real run on a build made from
	// source say it here; the app never does.
	Engine string
}

// Platform is the audiocpp platform.
type Platform struct {
	root           paths.Root
	row            string
	env            []string
	archive        *Archive
	models         []Model
	client         *http.Client
	goos, goarch   string
	espeakArchive  *espeak.Archive
	engineOverride string
}

var _ platform.Platform = (*Platform)(nil)

// espeak is the app's shared eSpeak NG, downloaded with this platform's checked download.
func (p *Platform) espeak() espeak.Component {
	return espeak.Component{Root: p.root, Client: p.client, Download: download, GOOS: p.goos, GOARCH: p.goarch, Archive: p.espeakArchive}
}

// New returns the platform for one install folder.
func New(o Options) *Platform {
	p := &Platform{root: o.Root, row: o.Row, env: append([]string(nil), o.Env...), archive: o.Archive,
		models: o.Models, client: o.Client, goos: o.GOOS, goarch: o.GOARCH, espeakArchive: o.EspeakArchive, engineOverride: o.Engine}
	if p.models == nil {
		p.models = Models
	}
	if p.goos == "" {
		p.goos = runtime.GOOS
	}
	if p.goarch == "" {
		p.goarch = runtime.GOARCH
	}
	return p
}

// Supported reports whether this OS and architecture have a pinned build to install.
func (p *Platform) Supported() bool {
	if p.archive != nil {
		return true
	}
	_, err := ArchiveFor(p.goos, p.goarch, RowCPU)
	return err == nil
}

// WithRow returns a copy that installs this row.
func (p *Platform) WithRow(row string) *Platform { q := *p; q.row = row; return &q }

// WithEnv returns a copy whose commands also carry env.
func (p *Platform) WithEnv(env []string) platform.Platform {
	q := *p
	q.env = append(append([]string(nil), p.env...), env...)
	return &q
}

func (p *Platform) Name() string       { return Name }
func (p *Platform) Provides() []string { return []string{Name} }

// Dir is platforms/audiocpp.
func (p *Platform) Dir() string { return filepath.Join(p.root.Dir(), "platforms", Name) }

// BinDir holds the release's files.
func (p *Platform) BinDir() string { return filepath.Join(p.Dir(), "bin") }

// ModelsDir holds one folder per model.
func (p *Platform) ModelsDir() string { return filepath.Join(p.Dir(), "models") }

// ServerDir holds the generated server.json.
func (p *Platform) ServerDir() string { return filepath.Join(p.Dir(), "server") }

// ServerPath is the audio.cpp server program.
func (p *Platform) ServerPath() string {
	name := "audiocpp_server"
	if p.goos == "windows" {
		name += ".exe"
	}
	return filepath.Join(p.BinDir(), name)
}

func (p *Platform) stateFile() string { return filepath.Join(p.Dir(), "platform.json") }

// State is platforms/audiocpp/platform.json.
type State struct {
	Name        string `json:"name"`
	Version     string `json:"version"`
	Row         string `json:"row"`
	SHA256      string `json:"sha256"`
	InstalledAt string `json:"installed_at"`
}

// Info reads platform.json; ok is false when the platform is not installed.
func (p *Platform) Info() (State, bool) {
	b, err := os.ReadFile(p.stateFile())
	if err != nil {
		return State{}, false
	}
	var s State
	if json.Unmarshal(b, &s) != nil || s.Name != Name {
		return State{}, false
	}
	return s, true
}

// Row is the installed build, or the one this value was made with while it is
// not installed yet.
func (p *Platform) RowName() string {
	if s, ok := p.Info(); ok {
		return s.Row
	}
	return p.row
}

// Status is Ready when platform.json is there (it is written last), says the
// pinned version, and the server program is still where it was left.
func (p *Platform) Status(context.Context) platform.Status {
	s, ok := p.Info()
	if !ok {
		if _, err := os.Stat(p.Dir()); err == nil {
			return platform.Status{Detail: "the audiocpp platform install did not finish: install it again"}
		}
		return platform.Status{Detail: "the audiocpp platform is not installed"}
	}
	if s.Version != Version && p.archive == nil {
		return platform.Status{Detail: fmt.Sprintf("the audiocpp platform is audio.cpp %s and this version of the app pins %s (repair it)", s.Version, Version)}
	}
	if _, err := os.Stat(p.ServerPath()); err != nil {
		return platform.Status{Detail: "the audiocpp platform is damaged: " + p.ServerPath() + " is missing (repair it)"}
	}
	return platform.Status{Ready: true}
}

// Install downloads the pinned build, checks its sha256, unpacks it beside bin/, checks the
// server program is in it, swaps it in and writes platform.json last. The row is cpu unless
// one was set. With the pinned build of that row already recorded and the server program
// there, it does nothing. Otherwise platform.json is removed first, so a cancelled or failed
// install leaves the platform not installed, and it can be run again. There is no disk-space
// or Windows path-length check before it.
func (p *Platform) Install(ctx context.Context, emit platform.Emit) error {
	row := p.row
	if row == "" {
		row = RowCPU
	}
	a := p.archive
	if a == nil {
		pinned, err := ArchiveFor(p.goos, p.goarch, row)
		if err != nil {
			return err
		}
		a = &pinned
	}
	if err := os.MkdirAll(p.Dir(), 0o755); err != nil {
		return err
	}
	if s, ok := p.Info(); ok && s.Version == Version && s.Row == row && s.SHA256 == a.SHA256 {
		if _, err := os.Stat(p.ServerPath()); err == nil {
			emit("audio.cpp " + Version + " (" + row + ") is already installed")
			return nil
		}
	}
	_ = os.Remove(p.stateFile()) // a repair is "not installed" until it is done
	tmp := p.BinDir() + ".new"
	_ = os.RemoveAll(tmp)
	for i, part := range append([]Archive{*a}, a.Extra...) {
		dest := filepath.Join(p.Dir(), "audio.zip")
		if i > 0 {
			dest = filepath.Join(p.Dir(), fmt.Sprintf("audio-%d.zip", i))
		}
		emit(fmt.Sprintf("Downloading audio.cpp %s (%s build) from %s", Version, row, part.URL))
		last := -1
		err := download(ctx, p.client, part.URL, part.SHA256, dest, func(done, total int64) {
			if pc := int(done * 100 / total); pc != last {
				last = pc
				emit(fmt.Sprintf("audio.cpp: %d%% of %d MB", pc, total>>20))
			}
		})
		if err != nil {
			_ = os.RemoveAll(tmp)
			if errors.Is(err, context.Canceled) || ctx.Err() != nil {
				return fmt.Errorf("cancelled: the audiocpp platform was not finished (install again to continue)")
			}
			return err
		}
		defer os.Remove(dest)
		emit("Checksum matches " + part.SHA256)
		if err := extractZip(dest, tmp); err != nil {
			_ = os.RemoveAll(tmp)
			return err
		}
	}
	if _, err := os.Stat(filepath.Join(tmp, filepath.Base(p.ServerPath()))); err != nil {
		_ = os.RemoveAll(tmp)
		return fmt.Errorf("the archive has no %s", filepath.Base(p.ServerPath()))
	}
	ServerFor(p.root).Stop()
	if err := os.RemoveAll(p.BinDir()); err != nil {
		_ = os.RemoveAll(tmp)
		return fmt.Errorf("cannot replace %s (is the audio.cpp server running? stop it first): %w", p.BinDir(), err)
	}
	if err := os.Rename(tmp, p.BinDir()); err != nil {
		return err
	}
	st := State{Name: Name, Version: Version, Row: row, SHA256: a.SHA256, InstalledAt: time.Now().UTC().Format(time.RFC3339)}
	b, _ := json.MarshalIndent(st, "", "  ")
	if err := os.WriteFile(p.stateFile(), b, 0o644); err != nil {
		return err
	}
	_ = os.Remove(p.recordFile()) // installed again: nothing to restore
	emit("The audiocpp platform is installed")
	return nil
}

// Repair is Install again, with the installed row. It therefore does nothing while
// platform.json matches and the server program is there, even if another file of the build
// is damaged.
func (p *Platform) Repair(ctx context.Context, emit platform.Emit) error {
	if s, ok := p.Info(); ok && p.row == "" {
		p = p.WithRow(s.Row)
	}
	return p.Install(ctx, emit)
}

// Uninstall removes platforms/audiocpp, models included, after stopping the server. The
// caller refuses while a model entry needs the platform.
func (p *Platform) Uninstall(_ context.Context, emit platform.Emit) error {
	ServerFor(p.root).Stop()
	if err := os.RemoveAll(p.Dir()); err != nil {
		return err
	}
	emit("The audiocpp platform is removed")
	return nil
}

// ErrNoRuntime is RemoveRuntime on a platform that has no runtime installed.
var ErrNoRuntime = errors.New("the audio.cpp runtime is not installed")

// RemoveRuntime deletes the runtime (the audio.cpp server and its files: bin/, server/, platform.json) and keeps the
// models. The models cannot generate until the runtime is installed again, which is Install (it replaces bin/ and
// leaves models/ alone). The server is stopped first. platform.json goes first, so a half-removed runtime reads
// as not installed.
func (p *Platform) RemoveRuntime(_ context.Context, emit platform.Emit) error {
	_, installed := p.Info()
	if _, err := os.Stat(p.BinDir()); !installed && err != nil {
		return ErrNoRuntime
	}
	ServerFor(p.root).Stop()
	if err := p.writeRecord(); err != nil { // what was there, so RestoreRuntime can install it again
		return err
	}
	if err := os.Remove(p.stateFile()); err != nil && !os.IsNotExist(err) {
		return err
	}
	for _, d := range []string{p.BinDir(), p.ServerDir()} {
		if err := os.RemoveAll(d); err != nil {
			return err
		}
	}
	emit("The audio.cpp runtime is removed; the models are kept (it can be restored)")
	return nil
}

// Command resolves a logical program: "server" is the audio.cpp server. A model
// is not a process of its own: the one server serves every installed model.
func (p *Platform) Command(_ *platform.Entry, argv []string) (platform.Command, error) {
	if len(argv) == 0 {
		return platform.Command{}, errors.New("empty command")
	}
	if argv[0] != "server" {
		return platform.Command{}, fmt.Errorf("the audiocpp platform does not provide %q", argv[0])
	}
	return platform.Command{Program: p.ServerPath(), Args: append([]string(nil), argv[1:]...),
		Env: append(os.Environ(), p.env...), Dir: p.BinDir()}, nil
}
