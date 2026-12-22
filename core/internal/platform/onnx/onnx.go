package onnx

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"runtime"
	"strings"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform"
)

// Name is the platform's name.
const Name = "onnx"

// Options configure the platform.
type Options struct {
	Root paths.Root
	// Env (KEY=VALUE) is added to every command's environment.
	Env []string
	// Runtime and Models replace the pinned archives (tests serve fake ones);
	// Engines does the same for the engines other than the default.
	Runtime *Archive
	Engines map[string]Archive
	Models  []Model
	Client  *http.Client
	// ModelPrefixes are the URL prefixes a model may be installed from
	// (DefaultModelPrefixes when empty).
	ModelPrefixes []string
	// Lookup replaces Spec's catalog lookup (tests).
	Lookup func(ctx context.Context, name string) (ModelSpec, error)
	// Program replaces the runtime's program (tests point it at a fake).
	Program []string
	// Threads is passed as --num-threads (0 = 2).
	Threads int
	// GOOS and GOARCH default to the running machine.
	GOOS, GOARCH string
}

// Platform is the onnx platform.
type Platform struct {
	root         paths.Root
	env          []string
	runtime      *Archive
	engines      map[string]Archive
	prefixes     []string
	models       []Model
	client       *http.Client
	program      []string
	threads      int
	goos, goarch string
	lookup       func(ctx context.Context, name string) (ModelSpec, error)
}

var _ platform.Platform = (*Platform)(nil)

// New returns the platform for one install folder.
func New(o Options) *Platform {
	p := &Platform{root: o.Root, env: append([]string(nil), o.Env...), runtime: o.Runtime, engines: o.Engines, prefixes: o.ModelPrefixes,
		models: o.Models, client: o.Client, program: o.Program, threads: o.Threads, goos: o.GOOS, goarch: o.GOARCH, lookup: o.Lookup}
	if len(p.prefixes) == 0 {
		p.prefixes = DefaultModelPrefixes
	}
	if p.goos == "" {
		p.goos = runtime.GOOS
	}
	if p.goarch == "" {
		p.goarch = runtime.GOARCH
	}
	if p.threads <= 0 {
		p.threads = 2
	}
	return p
}

// WithEnv returns a copy whose commands also carry env.
func (p *Platform) WithEnv(env []string) platform.Platform {
	q := *p
	q.env = append(append([]string(nil), p.env...), env...)
	return &q
}

func (p *Platform) Name() string       { return Name }
func (p *Platform) Provides() []string { return []string{Name} }

// Dir is platforms/onnx.
func (p *Platform) Dir() string { return filepath.Join(p.root.Dir(), "platforms", Name) }

// RuntimeDir is the unpacked runtime of the default engine.
func (p *Platform) RuntimeDir() string { return filepath.Join(p.Dir(), "runtime") }

// EngineDir is where one engine is unpacked: the default one where it always was
// (platforms/onnx/runtime), the others in platforms/onnx/runtimes/<version>.
func (p *Platform) EngineDir(version string) string {
	if version == "" || version == RuntimeVersion {
		return p.RuntimeDir()
	}
	return filepath.Join(p.Dir(), "runtimes", version)
}

// programName is the speech program, which every engine archive must have.
func (p *Platform) programName() string { return p.exe("sherpa-onnx-offline-tts") }

// exe is the file name of a runtime program on this OS.
func (p *Platform) exe(program string) string {
	if p.goos == "windows" {
		return program + ".exe"
	}
	return program
}

// sizeText is a download's size for a progress line: MB, or KB under one.
func sizeText(n int64) string {
	if n < 1<<20 {
		return fmt.Sprintf("%d KB", n>>10)
	}
	return fmt.Sprintf("%d MB", n>>20)
}

// logicalName is the name Command knows a runtime program by: "offline-tts" for
// sherpa-onnx-offline-tts, "online" for sherpa-onnx (the streaming recognizer).
func logicalName(program string) string {
	if program == "sherpa-onnx" {
		return "online"
	}
	return strings.TrimPrefix(program, "sherpa-onnx-")
}

// ModelsDir is where the entries' models are.
func (p *Platform) ModelsDir() string { return filepath.Join(p.Dir(), "models") }

// ModelDir is the folder of one entry's model.
func (p *Platform) ModelDir(m Model) string { return filepath.Join(p.ModelsDir(), m.Dir) }

// ProgramPath is the runtime's TTS program.
func (p *Platform) ProgramPath() string { return p.programPath("") }

func (p *Platform) programPath(version string) string {
	return filepath.Join(p.EngineDir(version), "bin", p.programName())
}

func (p *Platform) stateFile() string { return filepath.Join(p.Dir(), "platform.json") }

// State is platforms/onnx/platform.json.
type State struct {
	Name        string `json:"name"`
	Runtime     string `json:"runtime"`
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

// Status is Ready when platform.json is there (it is written last) and the
// program is still where it was left.
func (p *Platform) Status(context.Context) platform.Status {
	if _, ok := p.Info(); !ok {
		if _, err := os.Stat(p.Dir()); err == nil {
			return platform.Status{Detail: "the onnx platform install did not finish: install it again"}
		}
		return platform.Status{Detail: "the onnx platform is not installed"}
	}
	if len(p.program) == 0 {
		if _, err := os.Stat(p.ProgramPath()); err != nil {
			return platform.Status{Detail: "the onnx platform is damaged: " + p.ProgramPath() + " is missing (repair it)"}
		}
	}
	return platform.Status{Ready: true}
}

// Supported reports whether this OS and architecture have a pinned runtime to install.
func (p *Platform) Supported() bool {
	_, err := p.archive()
	return err == nil
}

func (p *Platform) archive() (Archive, error) { return p.engineArchive(RuntimeVersion) }

func (p *Platform) engineArchive(version string) (Archive, error) {
	if version == "" || version == RuntimeVersion {
		if p.runtime != nil {
			return *p.runtime, nil
		}
		return ArchiveFor(p.goos, p.goarch)
	}
	if a, ok := p.engines[version]; ok {
		return a, nil
	}
	return EngineArchive(version, p.goos, p.goarch)
}

func (p *Platform) engineMarker(version string) string {
	return filepath.Join(p.EngineDir(version), "engine.json")
}

// engineReady: the default engine is ready as Status says; another one when its
// engine.json (written last) is there and its program is still in place.
func (p *Platform) engineReady(ctx context.Context, version string) platform.Status {
	if version == "" || version == RuntimeVersion {
		return p.Status(ctx)
	}
	if _, err := os.Stat(p.engineMarker(version)); err != nil {
		if _, derr := os.Stat(p.EngineDir(version)); derr == nil {
			return platform.Status{Detail: "sherpa-onnx " + version + " did not finish installing: install it again"}
		}
		return platform.Status{Detail: "sherpa-onnx " + version + " is not installed"}
	}
	if len(p.program) == 0 {
		if _, err := os.Stat(p.programPath(version)); err != nil {
			return platform.Status{Detail: "sherpa-onnx " + version + " is damaged: " + p.programPath(version) + " is missing"}
		}
	}
	return platform.Status{Ready: true}
}

// InstallEngine installs one engine next to the others. The default engine is the
// platform itself (Install). It can be run again after a cancel or a failure: the
// old engine.json goes first, so a repair reads as not installed until it is done.
func (p *Platform) InstallEngine(ctx context.Context, version string, emit platform.Emit) error {
	if version == "" || version == RuntimeVersion {
		return p.Install(ctx, emit)
	}
	a, err := p.engineArchive(version)
	if err != nil {
		return err
	}
	_ = os.Remove(p.engineMarker(version))
	probe := func(dir string) error {
		if len(p.program) > 0 {
			return nil
		}
		if st, err := os.Stat(filepath.Join(dir, "bin", p.programName())); err != nil || st.IsDir() {
			return fmt.Errorf("the runtime archive has no bin/%s", p.programName())
		}
		return nil
	}
	if err := p.fetch(ctx, emit, "sherpa-onnx "+version, a, p.EngineDir(version), probe); err != nil {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		return err
	}
	b, _ := json.MarshalIndent(map[string]string{"engine": "sherpa-onnx " + version, "installed_at": time.Now().UTC().Format(time.RFC3339)}, "", "  ")
	if err := os.WriteFile(p.engineMarker(version), b, 0o644); err != nil {
		return err
	}
	emit("sherpa-onnx " + version + " is installed (CPU)")
	return nil
}

// model finds a pinned model, then one installed from the catalog.
func (p *Platform) model(pkg string) (Model, bool) {
	for _, m := range p.pinned() {
		if m.Package == pkg {
			return m, true
		}
	}
	return p.userModel(pkg)
}

func (p *Platform) pinned() []Model {
	if p.models != nil {
		return p.models
	}
	return Models()
}

// fetch downloads a checked archive and unpacks it into final, through
// final+".new", so a cancel or a bad archive leaves final as it was: the unpacked
// folder replaces it only after probe has found what it must hold. Nothing checks
// free disk space or path length before the download.
func (p *Platform) fetch(ctx context.Context, emit platform.Emit, what string, a Archive, final string, probe func(dir string) error) error {
	if err := os.MkdirAll(filepath.Dir(final), 0o755); err != nil {
		return err
	}
	dest := final + ".download"
	bare := strings.HasSuffix(a.URL, ".onnx") // a model that is one file, not an archive
	emit(fmt.Sprintf("Downloading %s from %s", what, a.URL))
	last := -1
	if err := download(ctx, p.client, a.URL, a.SHA256, dest, func(done, total int64) {
		if pc := int(done * 100 / total); pc != last {
			last = pc
			emit(fmt.Sprintf("%s: %d%% of %s", what, pc, sizeText(total)))
		}
	}); err != nil {
		return err
	}
	defer os.Remove(dest)
	emit("Checksum matches " + a.SHA256)
	tmp := final + ".new"
	_ = os.RemoveAll(tmp)
	if bare {
		if err := os.MkdirAll(tmp, 0o755); err != nil {
			return err
		}
		if err := os.Rename(dest, filepath.Join(tmp, path.Base(a.URL))); err != nil {
			return err
		}
	} else if err := extractTarBz2(ctx, dest, tmp); err != nil {
		_ = os.RemoveAll(tmp)
		return fmt.Errorf("unpack %s: %w", what, err)
	}
	if err := probe(tmp); err != nil {
		_ = os.RemoveAll(tmp)
		return err
	}
	if err := os.RemoveAll(final); err != nil {
		_ = os.RemoveAll(tmp)
		return err
	}
	return os.Rename(tmp, final)
}

// Install makes the platform: the default engine. It can be run again after a
// cancel or a failure. It also forgets the record RemoveRuntime left, whoever
// asked for the install.
func (p *Platform) Install(ctx context.Context, emit platform.Emit) error {
	a, err := p.archive()
	if err != nil {
		return err
	}
	if err := os.MkdirAll(p.Dir(), 0o755); err != nil {
		return err
	}
	_ = os.Remove(p.stateFile()) // a repair is "not installed" until it is done
	probe := func(dir string) error {
		if len(p.program) > 0 {
			return nil
		}
		prog := filepath.Join(dir, "bin", filepath.Base(p.ProgramPath()))
		if st, err := os.Stat(prog); err != nil || st.IsDir() {
			return fmt.Errorf("the runtime archive has no bin/%s", filepath.Base(p.ProgramPath()))
		}
		return nil
	}
	if err := p.fetch(ctx, emit, "sherpa-onnx "+RuntimeVersion, a, p.RuntimeDir(), probe); err != nil {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		return err
	}
	st := State{Name: Name, Runtime: "sherpa-onnx " + RuntimeVersion, InstalledAt: time.Now().UTC().Format(time.RFC3339)}
	b, _ := json.MarshalIndent(st, "", "  ")
	if err := os.WriteFile(p.stateFile(), b, 0o644); err != nil {
		return err
	}
	_ = os.Remove(p.recordFile()) // installed again: nothing to restore
	emit("The onnx platform is installed (CPU)")
	return nil
}

// Repair is Install again.
func (p *Platform) Repair(ctx context.Context, emit platform.Emit) error { return p.Install(ctx, emit) }

// Uninstall removes platforms/onnx, models included. The caller (extcatalog)
// refuses while an installed entry requires the platform, and while a model
// installed from the catalog exists: those are in no catalog entry and would be
// deleted silently.
func (p *Platform) Uninstall(_ context.Context, emit platform.Emit) error {
	if err := os.RemoveAll(p.Dir()); err != nil {
		return err
	}
	emit("The onnx platform is removed")
	return nil
}

// ErrNoRuntime is RemoveRuntime on a platform that has no runtime installed.
var ErrNoRuntime = errors.New("the sherpa-onnx runtime is not installed")

// RemoveRuntime deletes the runtime (the default engine in runtime/, the others in runtimes/, and platform.json) and
// keeps the models and the catalog cache. The models cannot generate until the runtime is installed again, which is
// Install (it replaces runtime/ and leaves models/ alone). platform.json goes first, so a half-removed runtime
// reads as not installed.
func (p *Platform) RemoveRuntime(_ context.Context, emit platform.Emit) error {
	_, installed := p.Info()
	if _, err := os.Stat(p.RuntimeDir()); !installed && err != nil {
		return ErrNoRuntime
	}
	if err := p.writeRecord(); err != nil { // what was there, so RestoreRuntime can install it again
		return err
	}
	if err := os.Remove(p.stateFile()); err != nil && !os.IsNotExist(err) {
		return err
	}
	for _, d := range []string{p.RuntimeDir(), filepath.Join(p.Dir(), "runtimes")} {
		if err := os.RemoveAll(d); err != nil {
			return err
		}
	}
	emit("The sherpa-onnx runtime is removed; the models are kept (it can be restored)")
	return nil
}

func (p *Platform) environ() []string {
	env := os.Environ()
	return append(env, p.env...)
}

// Command resolves the logical program of an entry (logicalName of its kind's
// program, e.g. "offline-tts"): the runtime's program with the arguments that name
// the entry's model files, then argv[1:]. The program is run directly, not through
// a shell.
func (p *Platform) Command(e *platform.Entry, argv []string) (platform.Command, error) {
	if len(argv) == 0 {
		return platform.Command{}, errors.New("empty command")
	}
	if e == nil {
		return platform.Command{}, fmt.Errorf("the onnx platform does not provide %q", argv[0])
	}
	m, ok := p.model(e.Package)
	if !ok {
		return platform.Command{}, fmt.Errorf("%s is not an onnx entry this version knows", e.Package)
	}
	k, ok := registry[m.Kind]
	if !ok {
		return platform.Command{}, fmt.Errorf("unknown model kind %q", m.Kind)
	}
	if argv[0] != logicalName(k.Program) {
		return platform.Command{}, fmt.Errorf("the onnx platform does not provide %q for %s", argv[0], m.Title)
	}
	l := m.Layout
	if len(l) == 0 && m.Kind == "kitten" {
		l = kittenPinned // the pinned nano has no layout of its own
	}
	args := k.Args(p.ModelDir(m), l)
	prog := filepath.Join(p.EngineDir(m.engine()), "bin", p.exe(k.Program))
	if k.Self {
		self, err := os.Executable()
		if err != nil {
			return platform.Command{}, err
		}
		library := filepath.Join(p.EngineDir(m.engine()), "bin", "onnxruntime.dll")
		prog, args = self, append([]string{k.Program, "--runtime=" + library}, args...)
	}
	if len(p.program) > 0 {
		prog = p.program[0]
		args = append(append([]string(nil), p.program[1:]...), args...)
	}
	switch k.ThreadsFlag {
	case "-":
	case "":
		args = append(args, "--num-threads="+fmt.Sprint(p.threads))
	default:
		args = append(args, k.ThreadsFlag+"="+fmt.Sprint(p.threads))
	}
	return platform.Command{Program: prog, Args: append(args, argv[1:]...), Env: p.environ(), Dir: p.root.Dir()}, nil
}

// Check says what Create would do; an onnx entry has nothing to dry-run.
func (p *Platform) Check(_ context.Context, e platform.Entry, emit platform.Emit) bool {
	m, ok := p.model(e.Package)
	if !ok {
		emit("Failed: " + e.Package + " is not an onnx entry this version knows")
		return false
	}
	emit(fmt.Sprintf("Would download %s (%s)", m.Title, sizeText(m.Archive.Size)))
	return true
}

func (p *Platform) entryFile(m Model) string { return filepath.Join(p.ModelDir(m), platform.EntryFile) }

// EntryStatus: installed when entry.json is there; a folder without it is partial.
func (p *Platform) EntryStatus(_ context.Context, e platform.Entry) platform.EntryStatus {
	m, ok := p.model(e.Package)
	if !ok {
		return platform.EntryStatus{}
	}
	if _, err := os.Stat(p.entryFile(m)); err == nil {
		return platform.EntryStatus{Installed: true}
	}
	if _, err := os.Stat(p.ModelDir(m)); err == nil {
		return platform.EntryStatus{Partial: true}
	}
	return platform.EntryStatus{}
}

// Create downloads and checks the entry's model, then writes entry.json.
func (p *Platform) Create(ctx context.Context, e platform.Entry, emit platform.Emit) bool {
	m, ok := p.model(e.Package)
	if !ok {
		emit("Failed: " + e.Package + " is not an onnx entry this version knows")
		return false
	}
	if !p.Status(ctx).Ready {
		emit("Failed: the onnx platform is not installed")
		return false
	}
	probe := func(dir string) error {
		for _, f := range m.Files {
			if _, err := os.Stat(filepath.Join(dir, f)); err != nil {
				return fmt.Errorf("the model archive has no %s", f)
			}
		}
		return nil
	}
	if err := p.fetch(ctx, emit, m.Title, m.Archive, p.ModelDir(m), probe); err != nil {
		if ctx.Err() != nil {
			emit("Cancelled: " + m.Title + " was not finished (install again to continue)")
		} else {
			emit("Failed to install " + m.Title + ": " + err.Error())
		}
		return false
	}
	b, _ := json.MarshalIndent(map[string]string{"package": e.Package, "platform": Name,
		"installed_at": time.Now().UTC().Format(time.RFC3339)}, "", "  ")
	if err := os.WriteFile(p.entryFile(m), b, 0o644); err != nil {
		emit("Failed: " + err.Error())
		return false
	}
	emit(m.Title + " is installed")
	return true
}

// Remove deletes the entry's model folder; the platform stays.
func (p *Platform) Remove(_ context.Context, e platform.Entry, emit platform.Emit) bool {
	m, ok := p.model(e.Package)
	if !ok {
		emit("Failed: " + e.Package + " is not an onnx entry this version knows")
		return false
	}
	if err := os.RemoveAll(p.ModelDir(m)); err != nil {
		emit("Failed to remove " + m.Title + ": " + err.Error())
		return false
	}
	_ = os.RemoveAll(p.ModelDir(m) + ".new")
	emit(m.Title + " is removed")
	return true
}

// IsOnnxEntry reports whether pkg is an entry this platform knows.
func (p *Platform) IsOnnxEntry(pkg string) bool { _, ok := p.model(pkg); return ok }

// trimTail keeps the last lines of a program's output for an error message.
func trimTail(lines []string, n int) string {
	if len(lines) > n {
		lines = lines[len(lines)-n:]
	}
	return strings.Join(lines, "\n")
}
