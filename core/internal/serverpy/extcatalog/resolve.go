package extcatalog

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"

	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/appconfig"
)

// DecoratorsEnv is the variable that carries the resolved decorators to extension processes. They get no control
// token (third-party code must not hold it), but their decorator imports are resolved at import time, so Go hands
// them the answer (tts_webui/extensions_loader/decorator_extensions.py reads it).
const DecoratorsEnv = "TTS_WEBUI_DECORATORS"

// ConfigSource gives the disabled and autostart lists of config.json. It is appconfig.Store: the lists are read on
// every call, under its mutex, and a value of the wrong type is an error, never read as "nothing disabled".
type ConfigSource interface {
	ExtensionLists() (appconfig.ExtensionLists, error)
}

// Loadable is one extension of a Resolve answer, in load order.
type Loadable struct {
	PackageName  string `json:"package_name"`
	Name         string `json:"name"`
	Requirements string `json:"requirements"`
	Proxy        string `json:"proxy"` // "native" runs in its own venv; "" imports in this process
	Enabled      bool   `json:"enabled"`
	Autostart    bool   `json:"autostart"`
	// Installed is check_if_package_installed: the venv of a native extension
	// exists, a built-in one, or the main env has the distribution. When pip
	// cannot be read it is true for an extension that needs pip, because
	// Python's import of the module is the real test and shows its own error.
	Installed bool `json:"installed"`
	// Version is the distribution's version in the main env, "" for a native or
	// built-in extension or when it is not installed.
	Version string `json:"version"`
	// ReactPage is the React UI page of the entry, for example "/onnx". The entry
	// stays in the lists (install, enable, disable) and the React menu does not
	// list a Gradio-menu entry for it. (The Gradio host builds no tabs at all.)
	ReactPage string `json:"react_page,omitempty"`
}

// Resolved is the answer of Resolve.
type Resolved struct {
	Extensions []Loadable `json:"extensions"`
	// DisabledNames (decorators only) is the whole disabled_decorators list:
	// package names, which Enabled already reflects, and decorator function
	// names, which only the importing side can match.
	DisabledNames []string `json:"disabled_names,omitempty"`
}

// Resolve is the ordered list of the extensions of one kind ("interface" or "decorator") and extension_class: the
// merged list reduced to the entries whose extension_type and extension_class match, each with its state from
// config.json. Enabled is "not in extensions.disabled" (for decorators, "not in extensions.disabled_decorators");
// Autostart is "in extensions.autostart" (interface only). Disabled entries stay in the list. An entry without a
// package_name cannot be imported and is left out with a log line; a missing name is the package_name.
//
// It answers the launcher's autostart, the React front's state and DecoratorEnv. The only Python that imports what is
// listed is the decorator loader.
func (s *Store) Resolve(kind, class string) (Resolved, error) {
	list, err := s.List(kind)
	if err != nil {
		return Resolved{}, err
	}
	if class == "" {
		return Resolved{}, invalidf("extension_class is required")
	}
	if s.opts.Config == nil {
		return Resolved{}, fmt.Errorf("extcatalog: no config source configured")
	}
	lists, err := s.opts.Config.ExtensionLists()
	if err != nil {
		return Resolved{}, err
	}
	disabled := lists.Disabled
	if kind == "decorator" {
		disabled = lists.DisabledDecorators
	}
	out := Resolved{Extensions: []Loadable{}}
	installs := s.Installs(context.Background())
	if installs.Err != nil {
		s.opts.Logf("extcatalog: cannot read the installed packages, assuming they are installed: %v", installs.Err)
	}
	for _, x := range list {
		// The "extension_type" of an entry is the kind of the list it belongs to.
		if x.Str("extension_type") != kind || x.Str("extension_class") != class {
			continue
		}
		pkg := x.Str("package_name")
		if pkg == "" {
			s.opts.Logf("extcatalog: skipping an extension without package_name in the %s list", kind)
			continue
		}
		name := x.Str("name")
		if name == "" {
			name = pkg
		}
		l := Loadable{
			PackageName:  pkg,
			Name:         name,
			Requirements: x.Str("requirements"),
			Proxy:        x.Str("proxy"),
			Enabled:      !slices.Contains(disabled, pkg),
			ReactPage:    x.Str("react_page"),
		}
		l.Installed, l.Version = installs.Of(pkg, l.Proxy)
		if installs.Err != nil && NeedsPip(pkg, l.Proxy) {
			l.Installed = true
		}
		if kind == "interface" {
			l.Autostart = slices.Contains(lists.Autostart, pkg)
		}
		out.Extensions = append(out.Extensions, l)
	}
	if kind == "decorator" {
		out.DisabledNames = lists.DisabledDecorators
	}
	return out, nil
}

// DecoratorEnv is the DecoratorsEnv assignment for an extension process, with both classes:
// {"outer": Resolved, "inner": Resolved}. It is computed at each engine start.
//
// Open question (Rob): whether extension processes should apply decorators at all.
func (s *Store) DecoratorEnv() ([]string, error) {
	both := map[string]Resolved{}
	for _, class := range []string{"outer", "inner"} {
		r, err := s.Resolve("decorator", class)
		if err != nil {
			return nil, err
		}
		both[class] = r
	}
	b, err := json.Marshal(both)
	if err != nil {
		return nil, err
	}
	return []string{DecoratorsEnv + "=" + string(b)}, nil
}
