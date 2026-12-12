package extcatalog

// What the app decides about how an entry runs. The web catalog (embedded, or fetched from GitHub) lists what exists; it does
// not know which engines this app runs in their own environment ("proxy": "native") or which view they open on ("ui_stage"):
// the app's own list, the extensions.json in the project root, does. Its word wins for these two keys whichever layer the
// entry came from (a catalog entry that says nothing, or something older, is completed or replaced). Everything else about
// an entry stays the catalog's.
//
// "torch_cap" and "overrides" are the others: what an engine needs of torch is a fact about how the app installs it (the
// capped torch row, uv's --override), and a catalog that does not know the words must not turn the engine into one that
// the newest torch or a package's own pin breaks. The same goes for "python", "torch", "torch_by_gpu" and "requirements_by_gpu": the Python of
// the venv and the torch row (or the row per GPU choice) an engine runs on (ACE Music Flash: Python 3.13, cu130).

// appFields are the keys of an entry that the app's own list decides.
var appFields = []string{"proxy", "ui_stage", "torch_cap", "overrides", "python", "torch", "torch_by_gpu", "requirements_by_gpu"}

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

// apply sets the app's keys on an entry (in appFields order, so the entry's keys stay in a fixed order).
func (o appOverlay) apply(e *Obj) {
	fields := o[e.Str("package_name")]
	for _, k := range appFields {
		if v, ok := fields[k]; ok {
			e.Set(k, v)
		}
	}
}
