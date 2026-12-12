// Package extcatalog holds the extension lists, the installs and uninstalls, and the answer to "what loads". Every
// install of an extension, platform or model goes through it.
//
// It reads and merges the extension files (Store.Interface, Store.Decorators), checks and records pasted entries
// (ParseInput, Store.Add), installs through the platforms while streaming their output, and resolves which extensions
// load, in which order and state (Store.Resolve). Store.Handler is its HTTP API.
//
// It is mounted twice: on the app's control API and, for use with the app stopped, on the launcher, which builds its
// own Store behind its own token guard and does not pass on parse, add or install-entry (they take pasted text; see
// launcher/extensions.go). Python has bridge.extcatalog (tts_webui/core_bridge); its one user is the decorator loader
// (see DecoratorsEnv).
package extcatalog

import (
	"errors"
	"fmt"
	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/audiocpp"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/system"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/uv"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
)

const (
	baseFile     = "extensions.json"
	externalFile = "extensions.external.json"
)

// Options configures a Store.
type Options struct {
	Root  string // project root: holds extensions.json, .venvs/, installer_scripts/
	Token string // required; requests without it get 403
	// NoEmbeddedCatalog stops the catalog files embedded in the binary (catalogdata/) from standing in for the
	// clone on disk: a missing file is then an empty list. For tests that count entries.
	NoEmbeddedCatalog bool
	// CatalogURL is the directory the catalog's files are fetched from; "" is DefaultCatalogURL.
	CatalogURL string
	// HTTPClient fetches them; nil is a client with a 20 s timeout.
	HTTPClient *http.Client
	// Platform is the runtime installs run on (the main env's python and uv).
	Platform platform.Platform
	// UV is the platform own-venv entries (proxy: native) run on. Nil means
	// there is none: such an entry cannot be installed.
	UV *uv.Platform
	// ONNX is the platform the entries that require "onnx" run on (P8). Nil means
	// there is none: such an entry cannot be installed.
	ONNX *onnx.Platform
	// AudioCpp is the platform audio.cpp models run on. Nil means there is none: a
	// model cannot be installed.
	AudioCpp *audiocpp.Platform
	// MLX says whether this machine runs Apple's MLX (macOS on Apple silicon): it is the
	// requirement "mlx". Nil asks the OS and CPU of this process (gpu.MLXAvailable).
	MLX func() bool
	// StopEngine stops the running process of an own-venv engine before its venv
	// is removed (Windows will not delete a running python.exe). It returns true
	// when it stopped one. Nil means nothing runs engines in this process.
	StopEngine func(pkg string) bool
	// Config supplies the disabled and autostart lists for Resolve (appconfig.Store).
	Config ConfigSource
	// Pip lists the main env's distributions for Resolve's installed and
	// version (piplist.Store). Nil means no distribution is known.
	Pip  PackageSource
	Logf func(format string, args ...any)
}

// noEmbeddedByDefault is set by this package's tests (TestMain), whose lists count entries and start from an empty
// root; a test that wants the embedded files sets Options.NoEmbeddedCatalog false after clearing it.
var noEmbeddedByDefault bool

// Store serves the extcatalog API for one project root. One install, uninstall or dependency check runs at a time per
// Store (409 otherwise).
//
// Known limit: the app and the launcher each have a Store, with separate install locks and config mutexes, so both can
// install into the same files at the same time. An install made while the app runs takes effect at its next start.
type Store struct {
	opts    Options
	mu      sync.Mutex // serialises writes to extensions.external.json
	install sync.Mutex // one install at a time
	fetch   sync.Mutex // one catalog fetch at a time
}

func New(o Options) *Store {
	if o.Logf == nil {
		o.Logf = func(string, ...any) {}
	}
	if noEmbeddedByDefault {
		o.NoEmbeddedCatalog = true
	}
	if o.Platform == nil {
		// Installs run the python and uv on PATH, like a store with no prefix did.
		if root, err := paths.New(o.Root); err == nil {
			o.Platform = system.New(system.Options{Root: root})
		}
	}
	return &Store{opts: o}
}

// load reads one extension file. A missing or unreadable file is an empty
// document, like load_json_file (which prints and returns {}).
func (s *Store) load(rel string) *Obj {
	b, err := os.ReadFile(filepath.Join(s.opts.Root, rel))
	if err != nil {
		if !os.IsNotExist(err) {
			s.opts.Logf("extcatalog: cannot read %s: %v", rel, err)
		}
		return newObj()
	}
	v, err := Parse(b)
	o, ok := v.(*Obj)
	if err != nil || !ok {
		s.opts.Logf("extcatalog: %s is not a JSON object", rel)
		return newObj()
	}
	return o
}

func entries(v any) []*Obj {
	arr, _ := v.([]any)
	var out []*Obj
	for _, e := range arr {
		if o, ok := e.(*Obj); ok {
			out = append(out, o)
		}
	}
	return out
}

// dedupe keeps the first entry per package_name; entries without one are kept.
func dedupe(in []*Obj) []*Obj {
	seen := map[string]bool{}
	var out []*Obj
	for _, e := range in {
		if pkg := e.Str("package_name"); pkg != "" {
			if seen[pkg] {
				continue
			}
			seen[pkg] = true
		}
		out = append(out, e)
	}
	return out
}

// flattenTabs is _flatten_interface_tabs: "tabs" then every list in "tabsInGroups".
func flattenTabs(doc *Obj) []*Obj {
	v, _ := doc.Get("tabs")
	out := entries(v)
	if g, ok := doc.Get("tabsInGroups"); ok {
		if groups, ok := g.(*Obj); ok {
			for _, k := range groups.Keys {
				out = append(out, entries(groups.Vals[k])...)
			}
		}
	}
	return dedupe(out)
}

// Interface is the merged interface list: extensions.external.json over the catalog layer (catalogLayer) over
// extensions.json, then the audio.cpp models; the first entry per package_name wins. What the app decides about how an
// entry runs ("proxy" and "ui_stage", appFields) is the base file's whenever it says one, whichever layer the entry
// itself came from: the web catalog lists what exists, and it does not know which engines this app runs in their own
// environment.
func (s *Store) Interface() []*Obj {
	base, cat, ext := s.load(baseFile), s.catalogLayer(), s.load(externalFile)
	all := append(append(flattenTabs(ext), flattenTabs(cat)...), flattenTabs(base)...)
	out := dedupe(append(all, s.audioDerived()...))
	over := newAppOverlay(base)
	for _, e := range out {
		over.apply(e)
	}
	return out
}

// Decorators is the merged decorator list: external over catalog over base, first entry per package_name.
func (s *Store) Decorators() []*Obj {
	var all []*Obj
	for _, doc := range []*Obj{s.load(externalFile), s.catalogLayer(), s.load(baseFile)} {
		v, _ := doc.Get("decorators")
		all = append(all, entries(v)...)
	}
	return dedupe(all)
}

// List returns the merged list for kind "interface" or "decorator".
func (s *Store) List(kind string) ([]*Obj, error) {
	switch kind {
	case "interface":
		return s.Interface(), nil
	case "decorator":
		return s.Decorators(), nil
	}
	return nil, invalidf("kind must be interface or decorator, got %q", kind)
}

// Table is the Markdown table of the list tabs.
func (s *Store) Table(kind string) (string, error) {
	list, err := s.List(kind)
	if err != nil {
		return "", err
	}
	var b strings.Builder
	b.WriteString("| Title | Description |\n| --- | --- |\n")
	for _, x := range list {
		fmt.Fprintf(&b, "| %s | %s (website: %s) (extension_website: %s) |\n",
			x.Str("name"), x.Str("description"), x.Str("website"), x.Str("extension_website"))
	}
	return b.String(), nil
}

// installable lists the extensions the install and uninstall dropdowns offer:
// everything that is not built in; the interface list is sorted by name.
func (s *Store) installable(kind string) ([]*Obj, error) {
	list, err := s.List(kind)
	if err != nil {
		return nil, err
	}
	var out []*Obj
	for _, x := range list {
		if !platform.BuiltinTab(x.Str("package_name"), x.Str("proxy")) {
			out = append(out, x)
		}
	}
	if kind == "interface" {
		sort.SliceStable(out, func(i, j int) bool {
			return strings.ToLower(out[i].Str("name")) < strings.ToLower(out[j].Str("name"))
		})
	}
	return out, nil
}

// Choices are the package names of the install and uninstall dropdowns.
func (s *Store) Choices(kind string) ([]string, error) {
	list, err := s.installable(kind)
	if err != nil {
		return nil, err
	}
	out := []string{}
	for _, x := range list {
		out = append(out, x.Str("package_name"))
	}
	return out, nil
}

// find returns the installable (non-builtin) extension with this package name,
// looking in the interface list first, then the decorators.
func (s *Store) find(pkg string) (*Obj, error) {
	for _, kind := range []string{"interface", "decorator"} {
		list, _ := s.installable(kind)
		for _, x := range list {
			if x.Str("package_name") == pkg {
				return x, nil
			}
		}
	}
	return nil, fmt.Errorf("%w: no installable extension %q", errNotFound, pkg)
}

var (
	errInvalid  = errors.New("invalid")
	errNotFound = errors.New("not found")
	errBusy     = errors.New("busy")
)

func invalidf(format string, a ...any) error {
	return fmt.Errorf("%w: %s", errInvalid, fmt.Sprintf(format, a...))
}
