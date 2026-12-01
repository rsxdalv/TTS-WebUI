package extcatalog

// The stage an engine starts on (documentation/core-rewrite/ZERO-GRADIO.md, "Default stage").

const (
	StageClassic = "classic" // Gradio's own page in a frame
	StageMirror  = "mirror"  // the frontend's renderer on the Gradio engine
	StageLite    = "lite"    // the renderer on the Gradio-free shim
	StageBundled = "bundled" // the extension page the engine's package carries (EXT-PAGES.md), on the Gradio engine
)

// ValidStage reports whether s is one of the stage names.
func ValidStage(s string) bool {
	switch s {
	case StageClassic, StageMirror, StageLite, StageBundled:
		return true
	}
	return false
}

// canonicalStage reads a stage name as written by an older version: "custom" (a generated tab on the shim, retired because
// the page it was is the bundled one now, and the generated tab was Lite with a copy of its UI) is "lite".
func canonicalStage(s string) string {
	if s == "custom" {
		return StageLite
	}
	return s
}

// UIStage is the stage pkg starts on: the first of its preferred views (UIViews: the local override of config.json
// (extensions.ui_stage), else the catalog entry's "ui.preferred", else its "ui_stage", else classic). An unknown value, an
// unreadable config, a package that is not in the catalog and an entry that is not an own-venv engine ("proxy": "native",
// the only kind that has a shim) all mean classic. Which view the page then shows can fall further down the list (a
// bundled page that is not installed); the process started is the first one's.
func (s *Store) UIStage(pkg string) string { return s.UIViews(pkg).Preferred[0] }
