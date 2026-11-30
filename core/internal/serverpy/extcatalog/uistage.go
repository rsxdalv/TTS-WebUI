package extcatalog

// The stage an engine starts on (documentation/core-rewrite/ZERO-GRADIO.md, "Default stage").

const (
	StageClassic = "classic" // Gradio's own page in a frame
	StageMirror  = "mirror"  // the frontend's renderer on the Gradio engine
	StageLite    = "lite"    // the renderer on the Gradio-free shim
	StageCustom  = "custom"  // a generated component on the shim (Go treats it as lite)
	StageBundled = "bundled" // the extension page the engine's package carries (EXT-PAGES.md), on the Gradio engine
)

// ValidStage reports whether s is one of the stage names.
func ValidStage(s string) bool {
	switch s {
	case StageClassic, StageMirror, StageLite, StageCustom, StageBundled:
		return true
	}
	return false
}

// UIStage is the stage pkg starts on: the first of its preferred views (UIViews: the local override of config.json
// (extensions.ui_stage), else the catalog entry's "ui.preferred", else its "ui_stage", else classic). An unknown value, an
// unreadable config, a package that is not in the catalog and an entry that is not an own-venv engine ("proxy": "native",
// the only kind that has a shim) all mean classic. Which view the page then shows can fall further down the list (a
// bundled page that is not installed); the process started is the first one's.
func (s *Store) UIStage(pkg string) string { return s.UIViews(pkg).Preferred[0] }
