package extcatalog

import (
	"slices"
	"strings"
)

// What the app decides about how an entry runs. The web catalog (embedded, or fetched from GitHub) lists what exists; it does
// not know which engines this app runs in their own environment ("proxy": "native") or which view they open on ("ui_stage"):
// the app's own list, the extensions.json in the project root, does. Its word wins for the keys below whichever layer the
// entry came from (a catalog entry that says nothing, or something older, is completed or replaced). Everything else about
// an entry stays the catalog's: for an entry both lists have, a value only the root file holds has no effect, and
// TestAppListAgreesWithTheEmbeddedCatalog fails on it.
//
// "torch_cap" and "overrides": what an engine needs of torch is a fact about how the app installs it (the capped torch
// row, uv's --override), and a catalog that does not know the words must not turn the engine into one that the newest
// torch or a package's own pin breaks. The same goes for "python", "torch", "torch_by_gpu" and "requirements_by_gpu": the
// Python of the venv and the torch row (or the row per GPU choice) an engine runs on (ACE Music Flash: Python 3.13, cu130),
// for "env" (variables the engine's process needs) and for "extra_requirements": packages the engine imports and does not
// declare itself. Those are added to "requirements" (whose source stays the catalog's).
//
// "openai_model", "openai_stt" and "openai_stt_default" say what the app's OpenAI API serves from the engine, "validation"
// whether this app has run it, and "react_page" which page of the React UI replaces it.

// appFields are the keys of an entry that the app's own list decides.
var appFields = []string{"proxy", "ui_stage", "torch_cap", "overrides", "python", "torch", "torch_by_gpu", "requirements_by_gpu",
	"env", "extra_requirements", "openai_model", "openai_stt", "openai_stt_default", "validation", "react_page"}

// appListOnly are keys only the app's list has and nothing lays over the catalog: what an engine downloads on first
// use, which the Model Downloader reads from that list itself (react_ui_backend/go_default_models.go).
var appListOnly = []string{"default_models", "default_models_note"}

// appOverlay is what the app's list says about each package under appFields.
type appOverlay map[string]map[string]any

// newAppOverlay reads the app's list (the base file).
func newAppOverlay(base *Obj) appOverlay {
	out := appOverlay{}
	for _, e := range flattenTabs(base) {
		pkg := e.Str("package_name")
		if pkg == "" {
			continue
		}
		for _, k := range appFields {
			if v, ok := e.Get(k); ok {
				if out[pkg] == nil {
					out[pkg] = map[string]any{}
				}
				out[pkg][k] = v
			}
		}
	}
	return out
}

// apply sets the app's keys on an entry (in appFields order, so the entry's keys stay in a fixed order) and adds the
// app's "extra_requirements" to its "requirements".
func (o appOverlay) apply(e *Obj) {
	fields := o[e.Str("package_name")]
	for _, k := range appFields {
		if v, ok := fields[k]; ok {
			e.Set(k, v)
		}
	}
	extra, _ := fields["extra_requirements"].([]any)
	addRequirements(e, extra)
}

// addRequirements appends the packages of extra to the entry's "requirements" (the ones it does not name already). An
// entry with nothing to install ("" or "builtin") is left alone.
func addRequirements(e *Obj, extra []any) {
	req := e.Str("requirements")
	if req == "" || req == "builtin" {
		return
	}
	have := strings.Fields(req)
	for _, v := range extra {
		if s, ok := v.(string); ok && s != "" && !slices.Contains(have, s) {
			have = append(have, s)
			req += " " + s
		}
	}
	e.Set("requirements", req)
}
