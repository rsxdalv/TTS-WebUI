package extcatalog

import (
	"encoding/json"
	"strings"
	"testing"
)

// embeddedStore is a Store on an empty root that may use the embedded catalog files.
func embeddedStore(t *testing.T) (*Store, string) {
	t.Helper()
	noEmbeddedByDefault = false
	t.Cleanup(func() { noEmbeddedByDefault = true })
	return newStore(t)
}

func TestEmbeddedCatalogStandsInForTheClone(t *testing.T) {
	s, _ := embeddedStore(t)
	got := pkgs(s.Interface())
	// one entry of extensions.json and one of the catalog's own extensions.external.json
	for _, want := range []string{"tts_webui_extension.omnivoice", "extensions.builtin.extension_external_extensions_installer"} {
		if !strings.Contains(got, want) {
			t.Errorf("interface list lacks %s", want)
		}
	}
	// Decorator extensions are retired: the catalog lists none, the list stays for old user files.
	if d := s.Decorators(); len(d) != 0 {
		t.Errorf("the embedded catalog lists %d decorators", len(d))
	}
	doc := s.Catalog(t.Context())
	if doc.Source != SourceEmbedded {
		t.Errorf("source %q", doc.Source)
	}
	if len(doc.Broken) == 0 {
		t.Error("the broken entries are not listed")
	}
	if len(doc.NotRecommended) == 0 {
		t.Error("tabs_not_recomended is empty")
	}
	for _, k := range doc.TabsInGroups.Keys {
		if k == "example_extension" || k == "broken" {
			t.Errorf("group %q is not a category", k)
		}
	}
	if _, ok := doc.TabsInGroups.Vals["external"]; !ok {
		t.Error("the catalog's own additions (group external) are missing")
	}
	// no entry of the broken list is in a category as the same variant (audiocraft_plus is listed as an in-process
	// extension and broken as the own-venv one: the same package name, a different proxy)
	inGroups := map[string]bool{}
	for _, k := range doc.TabsInGroups.Keys {
		for _, e := range entries(doc.TabsInGroups.Vals[k]) {
			inGroups[e.Str("package_name")+"|"+e.Str("proxy")] = true
		}
	}
	for _, b := range doc.Broken {
		if inGroups[b.Str("package_name")+"|"+b.Str("proxy")] {
			t.Errorf("%s is both broken and listed", b.Str("package_name"))
		}
	}
}

func TestCatalogFileOnDiskWinsOverTheEmbeddedCopy(t *testing.T) {
	s, root := embeddedStore(t)
	writeFile(t, root, "data/extensions-catalog/lib/extensions.json",
		`{"tabsInGroups":{"tools":[`+entry("disk.one", "Disk One")+`,`+entry("extensions.builtin.disk_builtin", "Disk Builtin")+`]},"decorators":[]}`)
	doc := s.Catalog(t.Context())
	if doc.Source != SourceMixed {
		t.Errorf("source %q: extensions.json is on disk, the other two are not", doc.Source)
	}
	tools := entries(doc.TabsInGroups.Vals["tools"])
	if len(tools) != 2 || tools[0].Str("package_name") != "disk.one" {
		t.Fatalf("tools: %v", pkgs(tools))
	}
	if strings.Contains(pkgs(s.Interface()), "tts_webui_extension.kokoro") {
		t.Error("the embedded base file was read next to the one on disk")
	}
	if v, _ := tools[1].Get("installed"); v != true {
		t.Errorf("a built-in entry is installed: %v", v)
	}
	if v, _ := tools[0].Get("installed"); v != false {
		t.Errorf("an entry nothing installed: %v", v)
	}
	// the document the file came from is not changed by marking its entries
	if _, ok := s.catalogLayer().Vals["tabsInGroups"].(*Obj).Vals["tools"].([]any)[0].(*Obj).Get("installed"); ok {
		t.Error("installed leaked into the catalog layer")
	}
}

func TestInvalidCatalogFileOnDiskFallsBackToEmbedded(t *testing.T) {
	s, root := embeddedStore(t)
	writeFile(t, root, "data/extensions-catalog/lib/extensions.json", `not json`)
	if !strings.Contains(pkgs(s.Interface()), "tts_webui_extension.omnivoice") {
		t.Error("an unreadable file on disk left the catalog empty")
	}
}

func TestCatalogEndpoint(t *testing.T) {
	s, _ := embeddedStore(t)
	h := s.Handler()
	if c, _ := call(t, h, "GET", "/api/extcatalog/catalog", "", ""); c != 403 {
		t.Errorf("no token: %d", c)
	}
	if c, _ := call(t, h, "POST", "/api/extcatalog/catalog", "{}", "tok"); c != 405 {
		t.Errorf("wrong method: %d", c)
	}
	c, b := call(t, h, "GET", "/api/extcatalog/catalog", "", "tok")
	if c != 200 {
		t.Fatalf("%d %s", c, b)
	}
	var got struct {
		Source       string                       `json:"source"`
		TabsInGroups map[string][]json.RawMessage `json:"tabsInGroups"`
		Decorators   []map[string]any             `json:"decorators"`
		Broken       []map[string]any             `json:"broken"`
	}
	if err := json.Unmarshal([]byte(b), &got); err != nil {
		t.Fatal(err)
	}
	if got.Source != "embedded" || len(got.TabsInGroups["text-to-speech"]) == 0 || len(got.Decorators) != 0 || len(got.Broken) == 0 {
		t.Errorf("document: source %q, %d tts, %d decorators, %d broken", got.Source, len(got.TabsInGroups["text-to-speech"]), len(got.Decorators), len(got.Broken))
	}
}

func TestCatalogNamesLoseTheUvSuffix(t *testing.T) {
	o, err := Parse([]byte(`{"tabsInGroups":{"g":[{"package_name":"p.a","name":"A (uv)"},{"package_name":"p.b","name":"B"},{"name":"C (uv)"}]},"decorators":[{"package_name":"p.d","name":"D (uv)"}]}`))
	if err != nil {
		t.Fatal(err)
	}
	stripNameSuffix(o)
	g := o.(*Obj).Vals["tabsInGroups"].(*Obj).Vals["g"].([]any)
	got := []string{g[0].(*Obj).Str("name"), g[1].(*Obj).Str("name"), g[2].(*Obj).Str("name"), o.(*Obj).Vals["decorators"].([]any)[0].(*Obj).Str("name")}
	want := []string{"A", "B", "C (uv)", "D"}
	for i := range want {
		if got[i] != want[i] {
			t.Errorf("name %d = %q, want %q", i, got[i], want[i])
		}
	}
}
