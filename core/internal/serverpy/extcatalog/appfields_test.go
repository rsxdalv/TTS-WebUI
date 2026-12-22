package extcatalog

import "testing"

// The web catalog (the clone, the fetched copy or the embedded one) lists Kokoro without "proxy": "native" and without a
// ui_stage; the app's own list says both. The app's word has to win, or the engine is no engine: not installed, no page.
func TestTheAppsListDecidesHowAnEntryRuns(t *testing.T) {
	s, root := newStore(t)
	writeFile(t, root, "extensions.json", `{"tabs":[`+
		entry("eng.kokoro", "Kokoro", `"proxy":"native"`, `"ui_stage":"custom"`)+`,`+
		entry("eng.other", "Other", `"proxy":"native"`)+`]}`)
	writeFile(t, root, "data/extensions-catalog/lib/extensions.json", `{"tabsInGroups":{"text-to-speech":[`+
		entry("eng.kokoro", "Kokoro", `"recommended":true`)+`,`+
		entry("eng.other", "Other", `"proxy":"native"`, `"ui_stage":"lite"`)+`,`+
		entry("eng.catalogonly", "Catalog only")+`]}}`)

	got := map[string]*Obj{}
	for _, e := range s.Interface() {
		got[e.Str("package_name")] = e
	}
	if k := got["eng.kokoro"]; k.Str("proxy") != "native" || k.Str("ui_stage") != "custom" || k.Str("name") != "Kokoro" {
		t.Errorf("Kokoro: proxy %q, ui_stage %q (the app's list decides these two)", k.Str("proxy"), k.Str("ui_stage"))
	}
	if _, has := got["eng.kokoro"].Get("recommended"); !has {
		t.Error("everything else about the entry stays the catalog's")
	}
	if o := got["eng.other"]; o.Str("ui_stage") != "lite" || o.Str("proxy") != "native" {
		t.Errorf("an app list that says nothing about a key leaves the catalog's: %q %q", o.Str("proxy"), o.Str("ui_stage"))
	}
	if c := got["eng.catalogonly"]; c.Str("proxy") != "" {
		t.Errorf("an entry the app's list does not have is untouched: %q", c.Str("proxy"))
	}

	// the engine is an engine again: its stage and views resolve, instead of "classic only"
	if st := s.UIStage("eng.kokoro"); st != StageLite { // the app's list says "custom": an old name, read as lite
		t.Errorf("UIStage = %q", st)
	}
	if v := s.UIViews("eng.kokoro"); len(v.Supported) != len(Stages) {
		t.Errorf("views: %+v", v)
	}
}

// "extra_requirements" are packages an engine imports and does not declare: they join the requirements of whichever
// layer's entry is used, once.
func TestExtraRequirementsJoinTheCatalogsRequirements(t *testing.T) {
	s, root := newStore(t)
	writeFile(t, root, "extensions.json", `{"tabs":[`+
		entry("eng.a", "A", `"proxy":"native"`, `"extra_requirements":["librosa"]`)+`,`+
		entry("eng.apponly", "App only", `"extra_requirements":["librosa"]`)+`]}`)
	writeFile(t, root, "data/extensions-catalog/lib/extensions.json", `{"tabsInGroups":{"text-to-speech":[`+
		entry("eng.a", "A")+`]}}`)

	for _, pkg := range []string{"eng.a", "eng.apponly"} {
		e, err := s.find(pkg)
		if err != nil {
			t.Fatal(err)
		}
		want := "git+https://example.com/" + pkg + "@main librosa"
		if got := e.Str("requirements"); got != want {
			t.Errorf("%s: requirements %q, want %q", pkg, got, want)
		}
		if _, err := validateRequirements(e.Str("requirements")); err != nil {
			t.Error(err)
		}
	}

	e := entryOf(t, `{"requirements":"git+https://example.com/a@main librosa"}`)
	addRequirements(e, []any{"librosa"})
	if got := e.Str("requirements"); got != "git+https://example.com/a@main librosa" {
		t.Errorf("a package named already is not added again: %q", got)
	}
	e = entryOf(t, `{"requirements":"builtin"}`)
	addRequirements(e, []any{"librosa"})
	if got := e.Str("requirements"); got != "builtin" {
		t.Errorf("an entry with nothing to install stays so: %q", got)
	}
}
