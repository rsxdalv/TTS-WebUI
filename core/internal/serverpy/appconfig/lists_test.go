package appconfig

import (
	"os"
	"reflect"
	"testing"
)

func TestExtensionListsReadWhatTheOperationsWrite(t *testing.T) {
	s, _ := newStore(t)
	got, err := s.ExtensionLists() // creates the default file, whose lists are empty
	if err != nil || len(got.Disabled)+len(got.Autostart)+len(got.DisabledDecorators) != 0 {
		t.Fatalf("default: %+v %v", got, err)
	}
	s.SetExtensionDisabled("a", true)
	s.SetExtensionDisabled("b", true)
	s.SetExtensionAutostart("c", true)
	if got, _ = s.ExtensionLists(); !reflect.DeepEqual(got, ExtensionLists{Disabled: []string{"a", "b"}, Autostart: []string{"c"}}) {
		t.Fatalf("%+v", got)
	}
}

func TestExtensionListsOfAHandEditedFile(t *testing.T) {
	s, _ := newStore(t)
	write := func(doc string) {
		t.Helper()
		if err := os.WriteFile(s.path, []byte(doc), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	// No section at all, and entries that are not strings (they match no package).
	write(`{"gradio_interface_options":{}}`)
	if got, err := s.ExtensionLists(); err != nil || got.Disabled != nil {
		t.Fatalf("no section: %+v %v", got, err)
	}
	write(`{"extensions":{"disabled":["x",1,null,"y"],"disabled_decorators":["decorator_save_ogg"]}}`)
	got, err := s.ExtensionLists()
	if err != nil || !reflect.DeepEqual(got, ExtensionLists{Disabled: []string{"x", "y"}, DisabledDecorators: []string{"decorator_save_ogg"}}) {
		t.Fatalf("%+v %v", got, err)
	}
	// A wrong type is refused, not read as "nothing disabled".
	for _, bad := range []string{`{"extensions":[]}`, `{"extensions":{"disabled":"a"}}`, `{"extensions":{"autostart":{}}}`, `[1]`, `{`} {
		write(bad)
		if _, err := s.ExtensionLists(); err == nil {
			t.Errorf("accepted %s", bad)
		}
	}
	// Reading never changes the file.
	write(`{"extensions":{"disabled":["x"]}}`)
	s.ExtensionLists()
	if b, _ := os.ReadFile(s.path); string(b) != `{"extensions":{"disabled":["x"]}}` {
		t.Errorf("file rewritten: %s", b)
	}
}

func TestExtensionListsReadTheStageOverride(t *testing.T) {
	s, _ := newStore(t)
	write := func(doc string) {
		t.Helper()
		if err := os.WriteFile(s.path, []byte(doc), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	write(`{"extensions":{"ui_stage":{"a":"lite","b":"classic","c":1,"d":null}}}`)
	got, err := s.ExtensionLists()
	if err != nil || !reflect.DeepEqual(got.UIStage, map[string]string{"a": "lite", "b": "classic"}) {
		t.Fatalf("%+v %v", got, err)
	}
	// a wrong type only loses the override: the lists next to it still load
	write(`{"extensions":{"ui_stage":["lite"],"disabled":["x"]}}`)
	if got, err = s.ExtensionLists(); err != nil || got.UIStage != nil || len(got.Disabled) != 1 {
		t.Fatalf("%+v %v", got, err)
	}
}

func TestSetExtensionUIStageWritesAndClearsTheOverride(t *testing.T) {
	s, _ := newStore(t)
	if c, err := s.SetExtensionUIStage("a.b", "bundled"); err != nil || !c {
		t.Fatalf("set: %v %v", c, err)
	}
	if c, _ := s.SetExtensionUIStage("a.b", "bundled"); c {
		t.Fatal("the same value changed the file")
	}
	if _, err := s.SetExtensionUIStage("c.d", "lite"); err != nil {
		t.Fatal(err)
	}
	got, err := s.ExtensionLists()
	if err != nil || !reflect.DeepEqual(got.UIStage, map[string]string{"a.b": "bundled", "c.d": "lite"}) {
		t.Fatalf("%+v %v", got, err)
	}
	if c, _ := s.SetExtensionUIStage("a.b", ""); !c {
		t.Fatal("clear")
	}
	if c, _ := s.SetExtensionUIStage("a.b", ""); c {
		t.Fatal("clearing nothing changed the file")
	}
	if got, _ = s.ExtensionLists(); !reflect.DeepEqual(got.UIStage, map[string]string{"c.d": "lite"}) {
		t.Fatalf("after clear: %+v", got)
	}
	for _, bad := range []string{"nonsense", "Bundled", "lite "} {
		if _, err := s.SetExtensionUIStage("a.b", bad); err == nil || !IsInvalid(err) {
			t.Errorf("%q was accepted", bad)
		}
	}
	if _, err := s.SetExtensionUIStage("bad name", "lite"); err == nil {
		t.Error("a bad package name was accepted")
	}
}
