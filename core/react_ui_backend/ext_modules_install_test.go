package react_ui_backend

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// builtAddOn makes a folder like the add-on preset leaves.
func builtAddOn(t *testing.T, id string, extra map[string]string) string {
	t.Helper()
	dir := t.TempDir()
	files := map[string]string{
		"addon.build.json": `{"id":"` + id + `","name":"Test add-on","host_api":1,"build":"ab12","entry":"index.js"}`,
		"index.js":         "export function register(){}",
		"style.css":        "a{}",
		"index.js.map":     "{}",
		"README.md":        "left behind",
		".hidden.js":       "left behind",
		"sub/more.js":      "export const x=1",
	}
	for k, v := range extra {
		files[k] = v
	}
	for name, body := range files {
		p := filepath.Join(dir, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return dir
}

func exists(p string) bool { _, err := os.Stat(p); return err == nil }

func TestInstallAddOnCopiesListsAndServes(t *testing.T) {
	root := t.TempDir()
	info, err := InstallAddOn(root, builtAddOn(t, "hello", nil))
	if err != nil {
		t.Fatal(err)
	}
	if info.ID != "hello" || info.Dir != "extensions-ui/hello" || info.HostAPI != 1 || info.Build != "ab12" {
		t.Fatalf("info: %+v", info)
	}
	dest := filepath.Join(root, "extensions-ui", "hello")
	for _, f := range []string{"index.js", "style.css", "index.js.map", "sub/more.js", "addon.build.json"} {
		if !exists(filepath.Join(dest, filepath.FromSlash(f))) {
			t.Errorf("%s was not copied", f)
		}
	}
	for _, f := range []string{"README.md", ".hidden.js"} {
		if exists(filepath.Join(dest, f)) {
			t.Errorf("%s should have been left behind", f)
		}
	}
	// the app's own manifest route lists it, with its stylesheet
	w := extGet(newExtModules(root), "/ext-ui/manifest.json")
	var m struct {
		Modules []struct {
			ID  string
			CSS []string
		}
	}
	_ = json.Unmarshal(w.Body.Bytes(), &m)
	if len(m.Modules) != 1 || m.Modules[0].ID != "hello" || len(m.Modules[0].CSS) != 1 {
		t.Fatalf("manifest after install: %s", w.Body)
	}
	if extGet(newExtModules(root), "/ext-ui/files/hello/index.js").Code != 200 {
		t.Fatal("the installed module is not served")
	}
}

func TestInstallAddOnReplacesAndKeepsOtherEntriesAndKeys(t *testing.T) {
	root := t.TempDir()
	hand := `{"note":"kept","modules":[{"id":"other","dir":"elsewhere","entry":"x.js","host_api":1,"future_field":true}]}`
	if err := os.WriteFile(filepath.Join(root, ExtModulesFile), []byte(hand), 0o644); err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 2; i++ {
		if _, err := InstallAddOn(root, builtAddOn(t, "hello", nil)); err != nil {
			t.Fatal(err)
		}
	}
	data, _ := os.ReadFile(filepath.Join(root, ExtModulesFile))
	var doc struct {
		Note    string
		Modules []map[string]any
	}
	if err := json.Unmarshal(data, &doc); err != nil {
		t.Fatal(err)
	}
	if doc.Note != "kept" || len(doc.Modules) != 2 || doc.Modules[0]["future_field"] != true {
		t.Fatalf("a re-install must keep unknown keys and entries and not duplicate its own: %s", data)
	}
	list, err := ListAddOns(root)
	if err != nil || len(list) != 2 {
		t.Fatalf("list: %v %+v", err, list)
	}
	for _, a := range list {
		if a.ID == "other" && a.Problem == "" {
			t.Errorf("an entry pointing at a missing folder must say it is not served: %+v", a)
		}
		if a.ID == "hello" && a.Problem != "" {
			t.Errorf("hello should be fine: %+v", a)
		}
	}
}

func TestInstallAddOnRefusesWhatIsNotAnAddOn(t *testing.T) {
	root := t.TempDir()
	cases := map[string]string{
		"no build record": t.TempDir(),
		"bad id":          builtAddOn(t, "Bad Id", nil),
		"entry escapes":   builtAddOn(t, "esc", map[string]string{"addon.build.json": `{"id":"esc","host_api":1,"entry":"../x.js"}`}),
		"entry not js":    builtAddOn(t, "txt", map[string]string{"addon.build.json": `{"id":"txt","host_api":1,"entry":"style.css"}`}),
		"no host api":     builtAddOn(t, "noapi", map[string]string{"addon.build.json": `{"id":"noapi","entry":"index.js"}`}),
		"entry missing":   builtAddOn(t, "gone", map[string]string{"addon.build.json": `{"id":"gone","host_api":1,"entry":"nope.js"}`}),
	}
	for name, dir := range cases {
		if _, err := InstallAddOn(root, dir); err == nil {
			t.Errorf("%s: installed", name)
		}
	}
	if exists(filepath.Join(root, ExtModulesFile)) {
		t.Error("a refused install must not write the list")
	}
	entries, _ := os.ReadDir(filepath.Join(root, AddOnsDir))
	for _, e := range entries {
		t.Errorf("a refused install left %s behind", e.Name())
	}
}

func TestInstallAddOnRefusesASymlink(t *testing.T) {
	src := builtAddOn(t, "link", nil)
	secret := filepath.Join(t.TempDir(), "secret.js")
	_ = os.WriteFile(secret, []byte("secret"), 0o644)
	if err := os.Symlink(secret, filepath.Join(src, "leak.js")); err != nil {
		t.Skip("cannot make a symlink here:", err)
	}
	root := t.TempDir()
	if _, err := InstallAddOn(root, src); err == nil || !strings.Contains(err.Error(), "symlink") {
		t.Fatalf("want a symlink refusal, got %v", err)
	}
	if exists(filepath.Join(root, AddOnsDir, "link")) {
		t.Error("a refused install left its folder behind")
	}
}

func TestRemoveAddOn(t *testing.T) {
	root := t.TempDir()
	if _, err := InstallAddOn(root, builtAddOn(t, "hello", nil)); err != nil {
		t.Fatal(err)
	}
	// an entry that lives elsewhere is unlisted, its files are not touched
	elsewhere := filepath.Join(root, "mine")
	_ = os.MkdirAll(elsewhere, 0o755)
	_ = os.WriteFile(filepath.Join(elsewhere, "index.js"), []byte("x"), 0o644)
	top, modules, _ := readRawList(root)
	modules = append(modules, json.RawMessage(`{"id":"mine","dir":"mine","entry":"index.js","host_api":1}`))
	if err := writeRawList(root, top, modules); err != nil {
		t.Fatal(err)
	}

	if ok, err := RemoveAddOn(root, "hello"); !ok || err != nil {
		t.Fatalf("remove hello: %v %v", ok, err)
	}
	if exists(filepath.Join(root, AddOnsDir, "hello")) {
		t.Error("the installed folder should be gone")
	}
	if ok, err := RemoveAddOn(root, "mine"); !ok || err != nil {
		t.Fatalf("remove mine: %v %v", ok, err)
	}
	if !exists(filepath.Join(elsewhere, "index.js")) {
		t.Error("a folder outside extensions-ui/<id> must never be deleted")
	}
	if ok, _ := RemoveAddOn(root, "hello"); ok {
		t.Error("removing twice should say it was not listed")
	}
	if list, _ := ListAddOns(root); len(list) != 0 {
		t.Errorf("the list should be empty: %+v", list)
	}
}
