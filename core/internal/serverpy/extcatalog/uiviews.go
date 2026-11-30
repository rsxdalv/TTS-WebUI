package extcatalog

// The views of an engine's page (documentation/core-rewrite/ZERO-GRADIO.md, EXT-PAGES.md) and which of them an extension
// supports and prefers. The catalog entry says it, under "ui":
//
//	"ui": {"supported": ["classic", "mirror", "lite", "bundled"], "preferred": ["classic", "bundled"]}
//
//   - supported: the views the extension is verified for (the stage names: classic, mirror, lite, custom, bundled). The others
//     stay out of the way: the page offers them as "not set up for this extension".
//   - preferred: in order, the views it wants to open on. The first one that can be shown wins; the page falls through the list
//     (a bundled page that is not installed, a shim that failed) and ends on classic, which an engine always has.
//
// An entry with no "ui" keeps what it had: every view is supported, and "ui_stage" (one stage name) is the only preference.
// The local override of config.json (extensions.ui_stage) goes first in the preferred list, and may name a view the
// extension does not list (raising an engine to try a view before the catalog says so, or lowering one that misbehaves).

import "slices"

// Stages is every view name, in the order the page lists them.
var Stages = []string{StageClassic, StageMirror, StageLite, StageCustom, StageBundled}

// UIViews is what an engine supports and prefers. Both lists are in stage names, never empty, without repeats.
type UIViews struct {
	Supported []string `json:"supported"`
	Preferred []string `json:"preferred"`
}

// stageList reads a JSON list of stage names: unknown names and repeats are dropped, order kept. ok is false when v is not a list.
func stageList(v any) (out []string, ok bool) {
	list, isList := v.([]any)
	if !isList {
		return nil, false
	}
	for _, it := range list {
		if st, _ := it.(string); ValidStage(st) && !slices.Contains(out, st) {
			out = append(out, st)
		}
	}
	return out, true
}

// UIViews resolves the views of pkg: the entry's "ui", else its "ui_stage", else the defaults, with the local override first.
// A package that is not in the catalog, or is not an own-venv engine ("proxy": "native", the only kind that has a shim and
// a bundled page), supports and prefers classic only.
func (s *Store) UIViews(pkg string) UIViews {
	e, err := s.find(pkg)
	if err != nil || e.Str("proxy") != "native" {
		return UIViews{Supported: []string{StageClassic}, Preferred: []string{StageClassic}}
	}
	supported := slices.Clone(Stages)
	var preferred []string
	if raw, ok := e.Get("ui"); ok {
		if ui, isObj := raw.(*Obj); isObj {
			if v, ok := ui.Get("supported"); ok {
				if list, _ := stageList(v); len(list) > 0 {
					supported = list
				}
			}
			if v, ok := ui.Get("preferred"); ok {
				list, _ := stageList(v)
				for _, st := range list {
					if slices.Contains(supported, st) {
						preferred = append(preferred, st)
					}
				}
			}
		}
	} else if st := e.Str("ui_stage"); ValidStage(st) {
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
			if st, ok := lists.UIStage[pkg]; ok && ValidStage(st) {
				preferred = append([]string{st}, slices.DeleteFunc(slices.Clone(preferred), func(x string) bool { return x == st })...)
				if !slices.Contains(supported, st) {
					supported = append(supported, st)
				}
			}
		}
	}
	return UIViews{Supported: supported, Preferred: preferred}
}
