package extcatalog

import (
	"encoding/json"
	"os"
	"reflect"
	"slices"
	"testing"
)

// There are two lists of extensions: the app's (extensions.json in the project root) and the catalog's (catalogdata/,
// embedded in the binary). For a package both have, the catalog's entry is the one used and only the keys of appFields
// are taken from the app's, so any other difference is an edit that silently does nothing: make the two entries say the
// same, or, for something the app decides, add the key to appFields.
func TestAppListAgreesWithTheEmbeddedCatalog(t *testing.T) {
	parse := func(b []byte, err error) *Obj {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
		v, err := Parse(b)
		o, ok := v.(*Obj)
		if err != nil || !ok {
			t.Fatalf("not a JSON object: %v", err)
		}
		return o
	}
	embedded := func(name string) *Obj {
		o := parse(embeddedCatalog.ReadFile("catalogdata/" + name))
		stripNameSuffix(o)
		return o
	}
	app := parse(os.ReadFile("../../../../extensions.json"))
	cat := mergeCatalog(embedded("extensions.json"), embedded("extensions.external.json"))
	decorators := func(doc *Obj) []*Obj {
		v, _ := doc.Get("decorators")
		return dedupe(entries(v))
	}
	plain := func(e *Obj, k string) (any, bool) {
		v, ok := e.Get(k)
		if !ok {
			return nil, false
		}
		b, err := json.Marshal(v)
		if err != nil {
			t.Fatal(err)
		}
		var out any
		if err := json.Unmarshal(b, &out); err != nil {
			t.Fatal(err)
		}
		return out, true
	}

	shared := 0
	for _, list := range [][2][]*Obj{{flattenTabs(app), flattenTabs(cat)}, {decorators(app), decorators(cat)}} {
		inCatalog := map[string]*Obj{}
		for _, e := range list[1] {
			inCatalog[e.Str("package_name")] = e
		}
		for _, a := range list[0] {
			pkg := a.Str("package_name")
			c := inCatalog[pkg]
			if c == nil {
				continue
			}
			shared++
			keys := slices.Concat(a.Keys, c.Keys)
			slices.Sort(keys)
			for _, k := range slices.Compact(keys) {
				if slices.Contains(appFields, k) || slices.Contains(appListOnly, k) {
					continue
				}
				av, inA := plain(a, k)
				cv, inC := plain(c, k)
				if inA != inC || !reflect.DeepEqual(av, cv) {
					t.Errorf("%s %q: extensions.json has %v (present: %v), catalogdata has %v (present: %v)", pkg, k, av, inA, cv, inC)
				}
			}
		}
	}
	if shared == 0 {
		t.Error("the two lists share no package: nothing was compared")
	}
}
