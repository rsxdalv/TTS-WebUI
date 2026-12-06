package appconfig

import "fmt"

// ExtensionLists are the three lists of config.json's "extensions" section that
// decide which extensions load.
type ExtensionLists struct {
	Disabled           []string // interface extensions the user turned off
	Autostart          []string // native extensions started when the app starts
	DisabledDecorators []string // decorator packages and decorator function names
	// UIStage is the local override of an engine's starting stage ("extensions":
	// {"ui_stage": {"<package>": "classic|mirror|lite|bundled"}}). Values are not
	// checked here; extcatalog ignores one it does not know.
	UIStage map[string]string
}

// ExtensionLists reads the lists from the file, under the same mutex as the
// writes; like GET it creates the default file when there is none. A missing
// section or key is an empty list; a value of another type is refused, like the
// operations in ops.go do, and entries that are not strings can never match a
// package name and are dropped.
func (s *Store) ExtensionLists() (ExtensionLists, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	data, err := s.loadLocked()
	if err != nil {
		return ExtensionLists{}, err
	}
	v, err := parse(data)
	if err != nil {
		return ExtensionLists{}, fmt.Errorf("config.json is not valid JSON: %w", err)
	}
	doc, ok := v.(*object)
	if !ok {
		return ExtensionLists{}, &invalidError{"config.json is not a JSON object"}
	}
	sec, err := section(doc, "extensions")
	if err != nil {
		return ExtensionLists{}, err
	}
	var out ExtensionLists
	for _, f := range []struct {
		key string
		dst *[]string
	}{
		{"disabled", &out.Disabled},
		{"autostart", &out.Autostart},
		{"disabled_decorators", &out.DisabledDecorators},
	} {
		l, err := stringList(sec, f.key)
		if err != nil {
			return ExtensionLists{}, err
		}
		for _, e := range l {
			if name, ok := e.(string); ok {
				*f.dst = append(*f.dst, name)
			}
		}
	}
	// A wrong type here is ignored, not refused: it only picks a stage, and a typo
	// must not stop the lists above from loading.
	if v, ok := sec.get("ui_stage"); ok {
		if o, ok := v.(*object); ok {
			for _, it := range o.Items {
				if stage, ok := it.Val.(string); ok {
					if out.UIStage == nil {
						out.UIStage = map[string]string{}
					}
					out.UIStage[it.Key] = stage
				}
			}
		}
	}
	return out, nil
}
