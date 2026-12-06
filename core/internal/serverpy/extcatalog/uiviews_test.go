package extcatalog

import (
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/appconfig"
)

// viewsFile writes the views.json of an extension's package in its own environment, where the app reads it.
func viewsFile(t *testing.T, root, pkg, body string) {
	t.Helper()
	writeFile(t, root, filepath.ToSlash(filepath.Join(".venvs", pkg, "Lib", "site-packages", strings.ReplaceAll(pkg, ".", "/"), "ui", "views.json")), body)
}

func TestUIViews(t *testing.T) {
	override := map[string]string{}
	s, root := newStore(t)
	s.opts.Config = fakeConfig{lists: appconfig.ExtensionLists{UIStage: override}}
	writeFile(t, root, "extensions.json", `{"tabs":[`+
		entry("eng.tortoise", "T", `"proxy":"native"`)+`,`+
		entry("eng.narrow", "N", `"proxy":"native"`)+`,`+
		entry("eng.nopref", "P", `"proxy":"native"`)+`,`+
		entry("eng.noclassic", "Q", `"proxy":"native"`)+`,`+
		// no views.json: everything is supported, the old ui_stage is the one preference
		entry("eng.legacy", "L", `"proxy":"native"`, `"ui_stage":"custom"`)+`,`+
		entry("eng.plain", "M", `"proxy":"native"`)+`,`+
		entry("tab.inproc", "E", `"ui_stage":"lite"`)+`]}`)
	// Tortoise: supports four views, prefers Gradio and then the bundled page
	viewsFile(t, root, "eng.tortoise", `{"supported":["classic","mirror","lite","bundled"],"preferred":["classic","bundled"]}`)
	// a preference outside what is supported is dropped; unknown names and repeats too
	viewsFile(t, root, "eng.narrow", `{"supported":["classic","turbo","classic","lite"],"preferred":["bundled","lite","mirror","lite"]}`)
	// no preference: classic when it is supported, else the first supported view
	viewsFile(t, root, "eng.nopref", `{"supported":["lite","bundled"]}`)
	viewsFile(t, root, "eng.noclassic", `{"supported":["bundled","lite"],"preferred":[]}`)

	all := Stages
	for pkg, want := range map[string]UIViews{
		"eng.tortoise":  {[]string{"classic", "mirror", "lite", "bundled"}, []string{"classic", "bundled"}, true},
		"eng.narrow":    {[]string{"classic", "lite"}, []string{"lite"}, true},
		"eng.nopref":    {[]string{"lite", "bundled"}, []string{"lite"}, true},
		"eng.noclassic": {[]string{"bundled", "lite"}, []string{"bundled"}, true},
		"eng.legacy":    {all, []string{"lite"}, false}, // no views.json: not declared, every view is shown; an old "custom" reads as lite
		"eng.plain":     {all, []string{"classic"}, false},
		"tab.inproc":    {[]string{"classic"}, []string{"classic"}, false}, // not an own-venv engine: no shim, no bundled page
		"unknown":       {[]string{"classic"}, []string{"classic"}, false},
	} {
		if got := s.UIViews(pkg); !reflect.DeepEqual(got, want) {
			t.Errorf("UIViews(%s) = %+v, want %+v", pkg, got, want)
		}
	}

	// UIStage is the first preferred view: it is the process the engine starts
	for pkg, want := range map[string]string{"eng.tortoise": StageClassic, "eng.narrow": StageLite, "eng.legacy": StageLite, "eng.noclassic": StageBundled} {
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
		"eng.tortoise": {[]string{"classic", "mirror", "lite", "bundled"}, []string{"bundled", "classic"}, true},
		"eng.narrow":   {[]string{"classic", "lite", "bundled"}, []string{"bundled", "lite"}, true},
		"eng.nopref":   {[]string{"lite", "bundled", "mirror"}, []string{"mirror", "lite"}, true},
		"eng.plain":    {all, []string{"classic"}, false},
	} {
		if got := s.UIViews(pkg); !reflect.DeepEqual(got, want) {
			t.Errorf("with the override: UIViews(%s) = %+v, want %+v", pkg, got, want)
		}
	}

	// no config source at all: the package alone
	s.opts.Config = nil
	if got := s.UIViews("eng.tortoise").Preferred; !reflect.DeepEqual(got, []string{"classic", "bundled"}) {
		t.Errorf("without a config source: %v", got)
	}
}

func TestUIViewsFileOfThePackage(t *testing.T) {
	s, root := newStore(t)
	writeFile(t, root, "extensions.json", `{"tabs":[`+entry("eng.pkg", "P", `"proxy":"native"`, `"ui_stage":"lite"`)+`]}`)
	byEntry := UIViews{Supported: Stages, Preferred: []string{"lite"}} // not declared
	if got := s.UIViews("eng.pkg"); !reflect.DeepEqual(got, byEntry) {
		t.Fatalf("without the file: %+v", got)
	}

	// the installed package says it, and wins over the entry's ui_stage
	viewsFile(t, root, "eng.pkg", `{"supported":["classic","mirror","lite","bundled"],"preferred":["bundled","classic"]}`)
	want := UIViews{Supported: []string{"classic", "mirror", "lite", "bundled"}, Preferred: []string{"bundled", "classic"}, Declared: true}
	if got := s.UIViews("eng.pkg"); !reflect.DeepEqual(got, want) {
		t.Errorf("the installed package says it: %+v, want %+v", got, want)
	}
	if got := s.UIStage("eng.pkg"); got != StageBundled {
		t.Errorf("UIStage = %q", got)
	}

	// unknown names are dropped, a preference outside what is supported too
	viewsFile(t, root, "eng.pkg", `{"supported":["lite","turbo"],"preferred":["bundled","lite"]}`)
	if got := s.UIViews("eng.pkg"); !reflect.DeepEqual(got, UIViews{Supported: []string{"lite"}, Preferred: []string{"lite"}, Declared: true}) {
		t.Errorf("cleaned: %+v", got)
	}
	// a broken file, or one over the limit, says nothing
	viewsFile(t, root, "eng.pkg", `{not json`)
	if got := s.UIViews("eng.pkg"); !reflect.DeepEqual(got, byEntry) {
		t.Errorf("a broken file: %+v", got)
	}
	viewsFile(t, root, "eng.pkg", strings.Repeat(" ", viewsFileMax+1)+`{"preferred":["bundled"]}`)
	if got := s.UIViews("eng.pkg"); !reflect.DeepEqual(got, byEntry) {
		t.Errorf("a file over the limit: %+v", got)
	}
}
