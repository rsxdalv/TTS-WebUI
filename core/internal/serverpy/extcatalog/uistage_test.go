package extcatalog

import (
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/appconfig"
)

func TestUIStage(t *testing.T) {
	override := map[string]string{}
	s, root := newStore(t)
	s.opts.Config = fakeConfig{lists: appconfig.ExtensionLists{UIStage: override}}
	writeFile(t, root, "extensions.json", `{"tabs":[`+
		entry("eng.custom", "A", `"proxy":"native"`, `"ui_stage":"custom"`)+`,`+
		entry("eng.lite", "B", `"proxy":"native"`, `"ui_stage":"lite"`)+`,`+
		entry("eng.none", "C", `"proxy":"native"`)+`,`+
		entry("eng.bogus", "D", `"proxy":"native"`, `"ui_stage":"turbo"`)+`,`+
		entry("tab.inproc", "E", `"ui_stage":"lite"`)+`]}`)

	for pkg, want := range map[string]string{
		"eng.custom": StageLite, // an old "custom" reads as lite
		"eng.lite":   StageLite,
		"eng.none":   StageClassic, // missing
		"eng.bogus":  StageClassic, // unknown value
		"tab.inproc": StageClassic, // not an own-venv engine: it has no shim
		"unknown":    StageClassic, // not in the catalog
	} {
		if got := s.UIStage(pkg); got != want {
			t.Errorf("UIStage(%s) = %q, want %q", pkg, got, want)
		}
	}

	// the local override wins in both directions, an invalid one is ignored, and it cannot give an in-process tab a shim
	override["eng.custom"] = StageClassic
	override["eng.none"] = StageMirror
	override["eng.lite"] = "turbo"
	override["tab.inproc"] = StageLite
	for pkg, want := range map[string]string{
		"eng.custom": StageClassic,
		"eng.none":   StageMirror,
		"eng.lite":   StageLite,
		"tab.inproc": StageClassic,
	} {
		if got := s.UIStage(pkg); got != want {
			t.Errorf("with the override: UIStage(%s) = %q, want %q", pkg, got, want)
		}
	}

	// no config source at all: the catalog alone
	s.opts.Config = nil
	if got := s.UIStage("eng.custom"); got != StageLite {
		t.Errorf("without a config source: %q", got)
	}
}
