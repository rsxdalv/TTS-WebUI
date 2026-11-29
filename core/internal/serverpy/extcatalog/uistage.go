package extcatalog

// The stage an engine starts on (documentation/core-rewrite/ZERO-GRADIO.md, "Default stage").

const (
	StageClassic = "classic" // Gradio's own page in a frame
	StageMirror  = "mirror"  // the frontend's renderer on the Gradio engine
	StageLite    = "lite"    // the renderer on the Gradio-free shim
	StageCustom  = "custom"  // a generated component on the shim (Go treats it as lite)
)

// ValidStage reports whether s is one of the four stage names.
func ValidStage(s string) bool {
	switch s {
	case StageClassic, StageMirror, StageLite, StageCustom:
		return true
	}
	return false
}

// UIStage is the stage pkg starts on: the local override of config.json
// (extensions.ui_stage) if it names a stage, else the catalog entry's "ui_stage",
// else classic. An unknown value, an unreadable config, a package that is not in
// the catalog and an entry that is not an own-venv engine ("proxy": "native", the
// only kind that has a shim) all mean classic.
func (s *Store) UIStage(pkg string) string {
	e, err := s.find(pkg)
	if err != nil || e.Str("proxy") != "native" {
		return StageClassic
	}
	if s.opts.Config != nil {
		if lists, err := s.opts.Config.ExtensionLists(); err == nil {
			if st, ok := lists.UIStage[pkg]; ok && ValidStage(st) {
				return st
			}
		}
	}
	if st := e.Str("ui_stage"); ValidStage(st) {
		return st
	}
	return StageClassic
}
