package extcatalog

import (
	"reflect"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/appconfig"
)

func TestUIViews(t *testing.T) {
	override := map[string]string{}
	s, root := newStore(t)
	s.opts.Config = fakeConfig{lists: appconfig.ExtensionLists{UIStage: override}}
	writeFile(t, root, "extensions.json", `{"tabs":[`+
		// Tortoise: supports four views, prefers Gradio and then the bundled page
		entry("eng.tortoise", "T", `"proxy":"native"`, `"ui":{"supported":["classic","mirror","lite","bundled"],"preferred":["classic","bundled"]}`)+`,`+
		// a preference outside what is supported is dropped; unknown names and repeats too
		entry("eng.narrow", "N", `"proxy":"native"`, `"ui":{"supported":["classic","turbo","classic","lite"],"preferred":["bundled","lite","mirror","lite"]}`)+`,`+
		// "ui" with no preference: classic when it is supported, else the first supported view
		entry("eng.nopref", "P", `"proxy":"native"`, `"ui":{"supported":["lite","bundled"]}`)+`,`+
		entry("eng.noclassic", "Q", `"proxy":"native"`, `"ui":{"supported":["bundled","lite"],"preferred":[]}`)+`,`+
		// no "ui": everything is supported, the old ui_stage is the one preference
		entry("eng.legacy", "L", `"proxy":"native"`, `"ui_stage":"custom"`)+`,`+
		entry("eng.plain", "M", `"proxy":"native"`)+`,`+
		entry("eng.garbage", "G", `"proxy":"native"`, `"ui":"lite"`, `"ui_stage":"lite"`)+`,`+
		entry("tab.inproc", "E", `"ui":{"supported":["lite"],"preferred":["lite"]}`)+`]}`)

	all := Stages
	for pkg, want := range map[string]UIViews{
		"eng.tortoise":  {[]string{"classic", "mirror", "lite", "bundled"}, []string{"classic", "bundled"}},
		"eng.narrow":    {[]string{"classic", "lite"}, []string{"lite"}},
		"eng.nopref":    {[]string{"lite", "bundled"}, []string{"lite"}},
		"eng.noclassic": {[]string{"bundled", "lite"}, []string{"bundled"}},
		"eng.legacy":    {all, []string{"custom"}},
		"eng.plain":     {all, []string{"classic"}},
		"eng.garbage":   {all, []string{"classic"}},                 // a "ui" that is not an object says nothing (and hides ui_stage, as an entry with a "ui" does)
		"tab.inproc":    {[]string{"classic"}, []string{"classic"}}, // not an own-venv engine: no shim, no bundled page
		"unknown":       {[]string{"classic"}, []string{"classic"}},
	} {
		if got := s.UIViews(pkg); !reflect.DeepEqual(got, want) {
			t.Errorf("UIViews(%s) = %+v, want %+v", pkg, got, want)
		}
	}

	// UIStage is the first preferred view: it is the process the engine starts
	for pkg, want := range map[string]string{"eng.tortoise": StageClassic, "eng.narrow": StageLite, "eng.legacy": StageCustom, "eng.noclassic": StageBundled} {
		if got := s.UIStage(pkg); got != want {
			t.Errorf("UIStage(%s) = %q, want %q", pkg, got, want)
		}
	}

	// the local override goes first, once, and may name a view the extension does not list; an invalid one is ignored
	override["eng.tortoise"] = StageBundled
	override["eng.narrow"] = StageBundled
	override["eng.nopref"] = StageMirror
	override["eng.plain"] = "turbo"
	for pkg, want := range map[string]UIViews{
		"eng.tortoise": {[]string{"classic", "mirror", "lite", "bundled"}, []string{"bundled", "classic"}},
		"eng.narrow":   {[]string{"classic", "lite", "bundled"}, []string{"bundled", "lite"}},
		"eng.nopref":   {[]string{"lite", "bundled", "mirror"}, []string{"mirror", "lite"}},
		"eng.plain":    {all, []string{"classic"}},
	} {
		if got := s.UIViews(pkg); !reflect.DeepEqual(got, want) {
			t.Errorf("with the override: UIViews(%s) = %+v, want %+v", pkg, got, want)
		}
	}

	// no config source at all: the catalog alone
	s.opts.Config = nil
	if got := s.UIViews("eng.tortoise").Preferred; !reflect.DeepEqual(got, []string{"classic", "bundled"}) {
		t.Errorf("without a config source: %v", got)
	}
}
