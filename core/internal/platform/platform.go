// Package platform is the seam between the core and the runtime an entry runs
// on. A Platform answers four questions about a shared runtime (status, install,
// repair, uninstall) and five about one catalog entry on it (create, dependency
// check, status, remove, command). Other packages ask a Platform for a Command
// instead of building one themselves.
//
// There is no main Python env any more, and one an older install made is not
// adopted. The default platform (detect) has none and runs only own-venv
// entries; system (the Python on PATH, --system-python) is adopted rather than
// installed.
//
// This package holds the interface, the install logic of in-process entries
// (Entries), the own-venv helpers, Run (a command's output, line by line) and
// Reporter (the steps of an install). Among its subpackages, requires resolves
// what an entry requires, detect picks the platform of an install folder, the
// other runtimes have one each, and dltest is a fake download server for their
// tests.
//
// # Not verified
//
// The system platform has unit tests, but no real run of it (natively, in Docker
// or in Colab) is recorded since the Gradio host was removed.
package platform

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"strings"
)

// Emit receives one output line of an install, a removal or a check.
type Emit func(line string)

// ErrNotInstallable is what Install, Repair and Uninstall answer for a platform
// this app does not install: system exists outside it, and an install with no
// main env (detect) has nothing there to install.
var ErrNotInstallable = errors.New("platform is managed outside this app")

// Status is the state of a platform's runtime. Ready means a Command can run;
// Detail is what the user is told when it is not.
type Status struct {
	Ready  bool
	Detail string
}

// Entry is what a platform needs to know about one catalog entry.
//
// Of the engine manifest fields that decision D5 names
// (documentation/core-rewrite/DECISIONS.md), nothing reads launch, health, api,
// ui, cancel or keep_alive. Add a field only together with the code that reads
// it.
type Entry struct {
	Package      string   // package_name
	Name         string   // display name, for messages ("" = Package)
	Own          bool     // runs in its own venv (proxy: native); else in the main env
	Requirements []string // already validated requirement tokens
	Python       string   // Python version of an own-venv entry ("" = the platform's pin)
	TorchRow     string   // torch table row of an own-venv entry ("" = the default row of the GPU choice)
	// Overrides are requirement lines uv is told to apply over what packages ask for (`uv pip install --override`): an
	// engine whose package pins torch below what the row installs (moshi: torch<2.10) lists "torch>=2.2" so uv keeps
	// the row's torch instead of replacing it with the PyPI one.
	Overrides []string
	TorchCap  string // "2.9": the entry needs torch below 2.10, so it gets the capped sibling of its row ("" = no cap)
	// TorchByGPU names a torch row for the GPU choices it lists (the key is the choice's label, "NVIDIA GPU"); a choice it
	// does not list gets the default row, as an entry without the field. TorchRow, when set, wins over it. It is how an
	// engine that needs a newer torch than the app's (ACE Music Flash: cu130, torch 2.14) asks for it only where that row
	// has kernels and a build, and leaves a Mac, an AMD card or a card older than Turing on its own row.
	TorchByGPU map[string]string
	// RequirementsByGPU lists extra requirement tokens (already validated, like Requirements) that are appended to
	// Requirements for the GPU choices it lists. The key is the choice's label ("NVIDIA GPU"), or the label and an OS
	// after a bar ("NVIDIA GPU|windows"): a choice gets the tokens of its label, then those of its label and OS. A choice it
	// does not list gets Requirements alone. It is how an engine whose heavy packages only make sense on some GPUs (ACE
	// Music Flash: vLLM on NVIDIA, MLX on a Mac) keeps them out of the venv of an AMD card, where the row's torch would be
	// replaced by a CUDA one.
	RequirementsByGPU map[string][]string
}

// Label is the name shown in messages.
func (e Entry) Label() string {
	if e.Name != "" {
		return e.Name
	}
	return e.Package
}

// EntryStatus is whether an entry is installed on a platform.
type EntryStatus struct {
	Installed bool
	Partial   bool   // a directory is there but the install did not finish (own-venv)
	Version   string // the pip distribution's version; "" for an own-venv or built-in entry
}

// Command is a resolved process: the program, its arguments, the complete
// environment and the directory. No shell, no prefix.
type Command struct {
	Program string
	Args    []string
	Env     []string
	Dir     string
}

// Platform is a shared runtime.
type Platform interface {
	Name() string
	// Provides lists the names an entry may require that this platform
	// satisfies when its Status is Ready.
	Provides() []string

	Status(ctx context.Context) Status
	Install(ctx context.Context, emit Emit) error
	Repair(ctx context.Context, emit Emit) error
	Uninstall(ctx context.Context, emit Emit) error

	// Create installs an entry; it reports success by the returned bool and
	// says what happened through emit.
	Create(ctx context.Context, e Entry, emit Emit) bool
	// Check says what Create would do for an in-process entry, without doing it
	// (pip --dry-run), through emit.
	Check(ctx context.Context, e Entry, emit Emit) bool
	EntryStatus(ctx context.Context, e Entry) EntryStatus
	Remove(ctx context.Context, e Entry, emit Emit) bool
	// WithEnv returns a copy whose commands also carry env (KEY=VALUE, after
	// everything else, so it wins).
	WithEnv(env []string) Platform
	// Command resolves argv, whose first element is a logical program
	// ("python", "uv", "npm"), for entry e. e may be nil for the main env.
	Command(e *Entry, argv []string) (Command, error)
}

// VenvDir is the directory of an own-venv entry.
func VenvDir(root, pkg string) string { return filepath.Join(root, ".venvs", pkg) }

// VenvPython is the python of an own-venv entry.
func VenvPython(root, pkg string) string {
	if runtime.GOOS == "windows" {
		return filepath.Join(VenvDir(root, pkg), "Scripts", "python.exe")
	}
	return filepath.Join(VenvDir(root, pkg), "bin", "python")
}

// OwnVenvExists reports whether the entry's python is there. Without it
// OwnVenvCommand resolves nothing, so no engine starts.
func OwnVenvExists(root, pkg string) bool {
	st, err := os.Stat(VenvPython(root, pkg))
	return err == nil && !st.IsDir()
}

// Builtin reports whether a package name is a built-in extension.
func Builtin(pkg string) bool { return strings.Contains(pkg, "builtin") }

// BuiltinTab reports whether an entry is a built-in tab: part of the checkout (it
// ran inside the Gradio host, which is gone), never installed or removed on its own. A built-in entry with
// "proxy": "native" is not: its code is in the checkout (nothing to pip
// install) but it runs in its own venv, which is installed and removed like
// any other own-venv entry (the Model Downloader was the one built-in entry that
// did this; it is a Go route and a React page now, so none is left today).
func BuiltinTab(pkg, proxy string) bool { return Builtin(pkg) && proxy != "native" }

// OwnVenvCommand resolves "python" of an own-venv entry to the venv's python,
// run directly (no shell, no prefix). ok is false for anything else, which is
// then the platform's own business.
func OwnVenvCommand(root string, e *Entry, argv []string, env []string) (c Command, ok bool) {
	if e == nil || !e.Own || len(argv) == 0 || argv[0] != "python" || !OwnVenvExists(root, e.Package) {
		return Command{}, false
	}
	return Command{Program: VenvPython(root, e.Package), Args: append([]string(nil), argv[1:]...), Env: env, Dir: root}, true
}

// Files an own-venv install leaves in .venvs/<package>/ (the uv platform writes
// them): EntryFile when it is done, InstallingFile while it is not.
const (
	EntryFile      = "entry.json"
	InstallingFile = "installing.json"
)

// OwnVenvStatus is the state of an own-venv entry on disk: installed when
// entry.json is there. A venv an older install made has neither file and still
// has its python: it is installed too (an existing install is adopted, not
// migrated). A directory with the install marker, or with no python, is
// partial; no directory is absent.
func OwnVenvStatus(root, pkg string) EntryStatus {
	dir := VenvDir(root, pkg)
	if !dirExists(dir) {
		return EntryStatus{}
	}
	if _, err := os.Stat(filepath.Join(dir, EntryFile)); err == nil {
		return EntryStatus{Installed: true}
	}
	if _, err := os.Stat(filepath.Join(dir, InstallingFile)); err == nil || !OwnVenvExists(root, pkg) {
		return EntryStatus{Partial: true}
	}
	return EntryStatus{Installed: true}
}
