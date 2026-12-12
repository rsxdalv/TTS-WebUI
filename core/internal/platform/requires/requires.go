// Package requires is the `requires` of a catalog entry: the platforms and
// entries that must be present before it installs. A requirement is a platform
// name or another entry's package_name, with no version range. The package
// knows names, not catalogs, and does no I/O: the caller hands it the entries
// and what the active platform provides.
//
// The caller (serverpy/extcatalog) holds up the rest:
//
//   - the whole install is planned before anything runs: missing platforms
//     first, then entries, dependencies first. A failed step stops the plan;
//   - an unknown name, a cycle, or a missing requirement that cannot be
//     installed refuses the install (HTTP 400,
//     "<entry> requires <name> (<why>)" for the last), pasted entries included;
//   - removing what an installed entry requires is refused.
//
// # Not verified
//
// One entry requiring another (install order, refused removal) has only run
// against a fake catalog: in extensions.json, explicit requires name platforms
// only.
package requires

import (
	"fmt"
	"regexp"
	"sort"
	"strings"
)

// MainPython is the main Python env that an entry which runs in-process needs:
// the Python on PATH (--system-python). A normal install has none; its engines run
// in their own venvs on the uv platform.
const MainPython = "main-python"

// MLX is the accelerator name an entry requires to say it runs on Apple's MLX
// (macOS on Apple silicon). Unlike a platform it cannot be installed: the caller
// provides it when the machine has it.
const MLX = "mlx"

// reserved are the names no catalog entry may take: platforms, and the main env.
// The text is why a requirement that is not there cannot be satisfied.
var reserved = map[string]string{
	"openai":   "the openai platform is not available in this version",
	"uv":       "the uv platform is not installed",
	"audiocpp": "the audiocpp platform is not available here (this version pins only Windows x64 builds)",
	"onnx":     "the onnx platform is not available here (this version pins only Windows x64 builds)",
	"system":   "system is the Python on PATH (--system-python): it is not installed by this app",
	MLX:        "mlx needs a Mac with Apple silicon (macOS, arm64); this machine has none",
	MainPython: "this install has no main Python env (entries that run in-process need --system-python)",
}

// Reserved reports whether name is a platform name or the main env.
func Reserved(name string) bool { _, ok := reserved[name]; return ok }

var nameRe = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._-]*$`)

// Validate checks the syntax of a requires list: plain names, no repeats. A name
// is only ever looked up, never executed: the online catalog and pasted entries
// are untrusted.
func Validate(names []string) error {
	seen := map[string]bool{}
	for _, n := range names {
		if !nameRe.MatchString(n) {
			return fmt.Errorf("requires: %q is not a platform or entry name", n)
		}
		if seen[n] {
			return fmt.Errorf("requires: %q is listed twice", n)
		}
		seen[n] = true
	}
	return nil
}

// Derive is the requires of an entry that has none of its own (an explicit list
// replaces it): an own-venv engine ("proxy": "native") runs on uv; everything
// else (an in-process tab, a built-in tab, a decorator) needs the main Python
// env, which only the system platform provides.
func Derive(ownVenv bool) []string {
	if ownVenv {
		return []string{"uv"}
	}
	return []string{MainPython}
}

// Entry is one catalog entry, as far as requires is concerned.
type Entry struct {
	Name      string   // package_name
	Requires  []string // explicit or derived
	Installed bool
}

// Graph is the catalog plus what the active platform provides.
type Graph struct {
	Entries map[string]Entry
	// Provided maps a name the platform satisfies to the platform's name. Empty
	// when the platform is not ready (nothing is provided).
	Provided map[string]string
	// Installable maps a platform that is not there but can be installed to what
	// installing it does ("install the uv platform ..."). A requirement named
	// here is satisfied by installing it first, not refused.
	Installable map[string]string
}

// Req is the state of one requirement of an entry.
type Req struct {
	Name  string `json:"name"`
	Kind  string `json:"kind"`            // "platform" or "entry"
	State string `json:"state"`           // "ready" or "missing"
	Via   string `json:"via,omitempty"`   // what satisfies it
	Would string `json:"would,omitempty"` // what would be installed, or why it cannot be
	// Installable is true for a missing platform that an install can set up.
	Installable bool `json:"installable,omitempty"`
}

// Check says whether every name an entry requires exists: a platform name, the
// main env, or an entry of the catalog. It names the entry and the name.
func (g Graph) Check(entry string) error {
	e, ok := g.Entries[entry]
	if !ok {
		return fmt.Errorf("%s: not in the catalog", entry)
	}
	for _, n := range e.Requires {
		if _, ok := g.Entries[n]; !ok && !Reserved(n) {
			return fmt.Errorf("%s: requires %q, which is neither a platform nor an entry of the catalog", entry, n)
		}
	}
	return nil
}

// State is the state of each requirement of entry.
func (g Graph) State(entry string) []Req {
	e := g.Entries[entry]
	out := make([]Req, 0, len(e.Requires))
	for _, n := range e.Requires {
		out = append(out, g.one(n))
	}
	return out
}

func (g Graph) one(n string) Req {
	if via, ok := g.Provided[n]; ok {
		return Req{Name: n, Kind: "platform", State: "ready", Via: via}
	}
	if what, ok := g.Installable[n]; ok {
		return Req{Name: n, Kind: "platform", State: "missing", Would: what, Installable: true}
	}
	d, isEntry := g.Entries[n]
	if !isEntry {
		if why, ok := reserved[n]; ok {
			return Req{Name: n, Kind: "platform", State: "missing", Would: why}
		}
		return Req{Name: n, Kind: "entry", State: "missing", Would: "not in the catalog"}
	}
	if d.Installed {
		return Req{Name: n, Kind: "entry", State: "ready", Via: n}
	}
	return Req{Name: n, Kind: "entry", State: "missing", Would: "would install " + n}
}

// Plan is what installing an entry takes.
type Plan struct {
	// Steps are the entries to install, dependencies first, the entry last. An
	// entry that is already installed is not in it.
	Steps []string
	// Platforms are platforms to install before the first step, in order.
	Platforms []string
	// Blocked are requirements that cannot be satisfied by installing an entry:
	// a platform that is not there.
	Blocked []Req
}

// Resolve plans the install of entry: depth first, no repeats, a cycle is an
// error.
func (g Graph) Resolve(entry string) (Plan, error) {
	if err := g.Check(entry); err != nil {
		return Plan{}, err
	}
	var p Plan
	done := map[string]bool{}
	onPath := map[string]bool{}
	blocked := map[string]bool{}
	var visit func(n string, path []string) error
	visit = func(n string, path []string) error {
		if onPath[n] {
			return fmt.Errorf("requires cycle: %s", strings.Join(append(path, n), " -> "))
		}
		if done[n] {
			return nil
		}
		onPath[n] = true
		e := g.Entries[n]
		for _, r := range e.Requires {
			dep, isEntry := g.Entries[r]
			if !isEntry {
				if q := g.one(r); q.State != "ready" && !blocked[r] {
					blocked[r] = true
					if q.Installable {
						p.Platforms = append(p.Platforms, r)
					} else {
						p.Blocked = append(p.Blocked, q)
					}
				}
				continue
			}
			if dep.Installed {
				continue
			}
			if err := g.Check(r); err != nil {
				return err
			}
			if err := visit(r, append(path, n)); err != nil {
				return err
			}
		}
		onPath[n] = false
		done[n] = true
		p.Steps = append(p.Steps, n)
		return nil
	}
	if err := visit(entry, nil); err != nil {
		return Plan{}, err
	}
	return p, nil
}

// Dependants lists the installed entries that require name, sorted.
func (g Graph) Dependants(name string) []string {
	var out []string
	for _, e := range g.Entries {
		if !e.Installed || e.Name == name {
			continue
		}
		for _, r := range e.Requires {
			if r == name {
				out = append(out, e.Name)
				break
			}
		}
	}
	sort.Strings(out)
	return out
}
