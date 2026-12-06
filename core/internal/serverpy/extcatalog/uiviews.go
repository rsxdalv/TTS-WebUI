package extcatalog

// The views of an engine's page (documentation/core-rewrite/ZERO-GRADIO.md, EXT-PAGES.md) and which of them an extension
// supports and prefers. The extension says it itself, in its package, in its own environment:
//
//	ui/views.json   {"supported": ["classic", "mirror", "lite", "bundled"], "preferred": ["classic", "bundled"]}
//
//   - supported: the views the extension is verified for (the stage names: classic, mirror, lite, bundled; an old "custom" reads as lite). The others
//     stay out of the way: the page offers them as "not set up for this extension".
//   - preferred: in order, the views it wants to open on. The first one that can be shown wins; the page falls through the list
//     (a bundled page that is not installed, a shim that failed) and ends on classic, which an engine always has.
//
// With a views.json the page shows the preferred views by default; the user may turn on the other supported ones (a setting
// of the engine's page, kept in the browser).
//
// The catalog does not carry this: it is a list of what exists, and what an extension supports changes with the extension.
// An extension that ships no views.json keeps what it had: every view is supported, and the entry's "ui_stage" (one stage name,
// set by hand in the app's own extensions.json for Kokoro and MMS) is the only preference.
// The local override of config.json (extensions.ui_stage) goes first in the preferred list, and may name a view the
// extension does not list (raising an engine to try a view, or lowering one that misbehaves).

import (
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
)

// Stages is every view name, in the order the page lists them.
var Stages = []string{StageClassic, StageMirror, StageLite, StageBundled}

// UIViews is what an engine supports and prefers. Both lists are in stage names, never empty, without repeats.
type UIViews struct {
	Supported []string `json:"supported"`
	Preferred []string `json:"preferred"`
	// Declared is true when the extension's package says it (a views.json). Then the page shows the preferred views, and the
	// other supported ones only when the user turns them on; without it every view is shown, as before.
	Declared bool `json:"declared"`
}

// stageList reads a JSON list of stage names: unknown names and repeats are dropped, order kept. ok is false when v is not a list.
func stageList(v any) (out []string, ok bool) {
	list, isList := v.([]any)
	if !isList {
		return nil, false
	}
	for _, it := range list {
		if st, _ := it.(string); ValidStage(canonicalStage(st)) && !slices.Contains(out, canonicalStage(st)) {
			out = append(out, canonicalStage(st))
		}
	}
	return out, true
}

// UIViews resolves the views of pkg: the package's views.json, else the entry's "ui_stage", else the defaults, with the local override first.
// A package that is not in the catalog, or is not an own-venv engine ("proxy": "native", the only kind that has a shim and
// a bundled page), supports and prefers classic only.
func (s *Store) UIViews(pkg string) UIViews {
	e, err := s.find(pkg)
	if err != nil || e.Str("proxy") != "native" {
		return UIViews{Supported: []string{StageClassic}, Preferred: []string{StageClassic}}
	}
	supported := slices.Clone(Stages)
	var preferred []string
	d := s.packageViews(pkg)
	if d.ok {
		if len(d.supported) > 0 {
			supported = d.supported
		}
		for _, st := range d.preferred {
			if slices.Contains(supported, st) {
				preferred = append(preferred, st)
			}
		}
	} else if st := canonicalStage(e.Str("ui_stage")); ValidStage(st) {
		preferred = []string{st}
	}
	if len(preferred) == 0 {
		preferred = []string{StageClassic}
		if !slices.Contains(supported, StageClassic) {
			preferred = supported[:1]
		}
	}
	if s.opts.Config != nil {
		if lists, err := s.opts.Config.ExtensionLists(); err == nil {
			if st, ok := lists.UIStage[pkg]; ok && ValidStage(canonicalStage(st)) {
				st = canonicalStage(st)
				preferred = append([]string{st}, slices.DeleteFunc(slices.Clone(preferred), func(x string) bool { return x == st })...)
				if !slices.Contains(supported, st) {
					supported = append(supported, st)
				}
			}
		}
	}
	return UIViews{Supported: supported, Preferred: preferred, Declared: d.ok}
}

// declared is what the package says about the views.
type declared struct {
	supported, preferred []string
	ok                   bool // the source says something (even an empty list)
}

// viewsOf reads {"supported": [...], "preferred": [...]} through get.
func viewsOf(get func(string) (any, bool)) declared {
	d := declared{ok: true}
	if v, ok := get("supported"); ok {
		d.supported, _ = stageList(v)
	}
	if v, ok := get("preferred"); ok {
		d.preferred, _ = stageList(v)
	}
	return d
}

var viewsPkgName = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$`)

// viewsFileMax is the most the package's views.json may be.
const viewsFileMax = 64 * 1024

// packageViews reads ui/views.json from the package of pkg in its own environment
// (<root>/.venvs/<pkg>/Lib/site-packages/<pkg as a path>/ui/views.json, lib/python3.x/site-packages on Linux and macOS: the place
// react_ui_backend finds the bundled page). Not there, not a regular file inside the package, too big or not JSON: it says nothing.
func (s *Store) packageViews(pkg string) declared {
	if s.opts.Root == "" || !viewsPkgName.MatchString(pkg) {
		return declared{}
	}
	venv := filepath.Join(s.opts.Root, ".venvs", pkg)
	sites := []string{filepath.Join(venv, "Lib", "site-packages")}
	if m, err := filepath.Glob(filepath.Join(venv, "lib", "python3*", "site-packages")); err == nil {
		sites = append(sites, m...)
	}
	for _, site := range sites {
		ui := filepath.Join(site, filepath.FromSlash(strings.ReplaceAll(pkg, ".", "/")), "ui")
		real, err := filepath.EvalSymlinks(filepath.Join(ui, "views.json"))
		if err != nil {
			continue
		}
		realUI, err := filepath.EvalSymlinks(ui)
		if err != nil {
			continue
		}
		if r, err := filepath.Rel(realUI, real); err != nil || r == ".." || strings.HasPrefix(r, ".."+string(filepath.Separator)) {
			continue // a link out of the package folder
		}
		st, err := os.Stat(real)
		if err != nil || !st.Mode().IsRegular() || st.Size() > viewsFileMax {
			continue
		}
		data, err := os.ReadFile(real)
		if err != nil {
			continue
		}
		var m map[string]any
		if json.Unmarshal(data, &m) != nil {
			continue
		}
		return viewsOf(func(k string) (any, bool) { v, ok := m[k]; return v, ok })
	}
	return declared{}
}
