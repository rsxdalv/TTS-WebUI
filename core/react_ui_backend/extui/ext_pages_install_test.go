package extui

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const (
	goodRecord = `{"id":"hello","name":"Hello","pkg":"tts_webui_extension.hello",
		"ext":{"run":{"url":"/tts_webui_extension.hello/run"},"priv":{"url":"/api/go-data/privileges","method":"GET"}},
		"permissions":{"host":["history.add"],"logic":["ext.call"]}}`
	goodPage  = `{"schema":1,"id":"hello","title":"Hello"}`
	goodLogic = `tts.define({fns:{}})`
)

// builtFolder writes a page folder (the files of a build) and returns its absolute path.
func builtFolder(t *testing.T, files map[string]string) string {
	t.Helper()
	dir := t.TempDir()
	for name, body := range files {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return dir
}

func goodFolder(t *testing.T) string {
	return builtFolder(t, map[string]string{"extension.json": goodRecord, "page.json": goodPage, "logic.js": goodLogic, "README.md": "not copied"})
}

func previewOK(t *testing.T, dir string) *ExtPagePreview {
	t.Helper()
	pv, err := PreviewExtPage(dir)
	if err != nil {
		t.Fatal(err)
	}
	if !pv.OK || pv.Digest == "" {
		t.Fatalf("preview: %+v", pv.Problems)
	}
	return pv
}

func TestPreviewExtPageReadsAGoodFolder(t *testing.T) {
	pv := previewOK(t, goodFolder(t))
	if pv.Record.ID != "hello" || !pv.HasLogic || len(pv.Record.Ext) != 2 || pv.Record.Permissions.Host[0] != "history.add" {
		t.Errorf("record: %+v logic=%v", pv.Record, pv.HasLogic)
	}
	if !strings.Contains(string(pv.Page), `"title":"Hello"`) {
		t.Errorf("page: %s", pv.Page)
	}
}

func TestPreviewExtPageNamesWhatIsWrong(t *testing.T) {
	cases := map[string]struct {
		files map[string]string
		want  string
	}{
		"no record":          {map[string]string{"page.json": goodPage}, "extension.json is missing"},
		"no page":            {map[string]string{"extension.json": goodRecord}, "page.json is missing"},
		"id mismatch":        {map[string]string{"extension.json": goodRecord, "page.json": `{"schema":1,"id":"other"}`}, `says its id is "other"`},
		"not schema 1":       {map[string]string{"extension.json": goodRecord, "page.json": `{"schema":2,"id":"hello"}`}, "not a schema 1 page"},
		"page not json":      {map[string]string{"extension.json": goodRecord, "page.json": `<html>`}, "page.json is not a JSON page"},
		"typo in a key":      {map[string]string{"extension.json": `{"id":"hello","permisions":{"host":["x"]}}`, "page.json": goodPage}, "unknown field"},
		"bad id":             {map[string]string{"extension.json": `{"id":"Bad Id"}`, "page.json": `{"schema":1,"id":"Bad Id"}`}, "id must be"},
		"endpoint escapes":   {map[string]string{"extension.json": `{"id":"hello","pkg":"p.x","ext":{"a":{"url":"/api/extensions/uninstall"}}}`, "page.json": goodPage}, "is not allowed"},
		"endpoint no pkg":    {map[string]string{"extension.json": `{"id":"hello","ext":{"a":{"url":"/p.x/run"}}}`, "page.json": goodPage}, "pkg must be set"},
		"bad capability":     {map[string]string{"extension.json": `{"id":"hello","permissions":{"logic":["has space"]}}`, "page.json": goodPage}, "not a capability name"},
		"oversize page":      {map[string]string{"extension.json": goodRecord, "page.json": `{"schema":1,"id":"hello","pad":"` + strings.Repeat("x", extPageMaxBytes) + `"}`}, "is over"},
		"name has a newline": {map[string]string{"extension.json": `{"id":"hello","name":"a\nb"}`, "page.json": goodPage}, "control characters"},
	}
	for name, c := range cases {
		pv, err := PreviewExtPage(builtFolder(t, c.files))
		if err != nil {
			t.Errorf("%s: %v", name, err)
			continue
		}
		if pv.OK || pv.Digest != "" || !strings.Contains(strings.Join(pv.Problems, "\n"), c.want) {
			t.Errorf("%s: ok=%v problems=%v, want one containing %q", name, pv.OK, pv.Problems, c.want)
		}
	}
	for _, bad := range []string{"relative/dir", filepath.Join(t.TempDir(), "missing")} {
		if _, err := PreviewExtPage(bad); err == nil {
			t.Errorf("%q was accepted", bad)
		}
	}
}

func TestPreviewExtPageRefusesALinkedFile(t *testing.T) {
	dir := goodFolder(t)
	outside := filepath.Join(t.TempDir(), "secret.js")
	if err := os.WriteFile(outside, []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	os.Remove(filepath.Join(dir, "logic.js"))
	if err := os.Symlink(outside, filepath.Join(dir, "logic.js")); err != nil {
		t.Skip("no symlinks here:", err)
	}
	pv, _ := PreviewExtPage(dir)
	if pv.OK || !strings.Contains(strings.Join(pv.Problems, "\n"), "not a plain file") {
		t.Errorf("a linked logic.js was accepted: %+v", pv.Problems)
	}
}

func TestDigestFollowsEveryFile(t *testing.T) {
	base := previewOK(t, goodFolder(t)).Digest
	for _, change := range []map[string]string{
		{"extension.json": strings.Replace(goodRecord, `"Hello"`, `"Hello!"`, 1), "page.json": goodPage, "logic.js": goodLogic},
		{"extension.json": goodRecord, "page.json": strings.Replace(goodPage, "Hello", "Hallo", 1), "logic.js": goodLogic},
		{"extension.json": goodRecord, "page.json": goodPage, "logic.js": goodLogic + " "},
		{"extension.json": goodRecord, "page.json": goodPage}, // no logic
	} {
		if d := previewOK(t, builtFolder(t, change)).Digest; d == base {
			t.Errorf("the digest did not change for %v", change)
		}
	}
	if previewOK(t, goodFolder(t)).Digest != base {
		t.Error("the digest of the same files differs between folders")
	}
}

func readList(t *testing.T, root string) map[string]json.RawMessage {
	t.Helper()
	data, err := os.ReadFile(filepath.Join(root, ExtModulesFile))
	if err != nil {
		t.Fatal(err)
	}
	var top map[string]json.RawMessage
	if err := json.Unmarshal(data, &top); err != nil {
		t.Fatal(err)
	}
	return top
}

func TestInstallExtPageCopiesTwoFilesAndKeepsTheRestOfTheList(t *testing.T) {
	root := t.TempDir()
	if err := os.WriteFile(filepath.Join(root, ExtModulesFile), []byte(`{"modules":[{"id":"mod","dir":"extensions-ui/mod","entry":"i.js","host_api":1}],"future":{"x":1}}`), 0o644); err != nil {
		t.Fatal(err)
	}
	src := goodFolder(t)
	info, err := InstallExtPage(root, src, previewOK(t, src).Digest)
	if err != nil {
		t.Fatal(err)
	}
	if info.ID != "hello" || info.Dir != "extensions-pages/hello" || info.Problem != "" || !info.HasLogic {
		t.Errorf("info: %+v", info)
	}
	for _, f := range []string{"page.json", "logic.js"} {
		if _, err := os.Stat(filepath.Join(root, ExtPagesDir, "hello", f)); err != nil {
			t.Errorf("%s: %v", f, err)
		}
	}
	if _, err := os.Stat(filepath.Join(root, ExtPagesDir, "hello", "README.md")); err == nil {
		t.Error("a file nobody approved was copied")
	}
	top := readList(t, root)
	var future bytes.Buffer
	_ = json.Compact(&future, top["future"]) // the file is re-indented on write; the data is what must stay
	if future.String() != `{"x":1}` || !strings.Contains(string(top["modules"]), `"mod"`) {
		t.Errorf("the other keys were not kept: %s", top)
	}
	// and the host serves it
	if pages := (&extPages{root: root}).read(); len(pages) != 1 || pages[0].ID != "hello" {
		t.Errorf("served pages: %+v", pages)
	}
	entries, _ := os.ReadDir(filepath.Join(root, ExtPagesDir))
	for _, e := range entries {
		if strings.HasPrefix(e.Name(), ".tmp-") {
			t.Errorf("left behind: %s", e.Name())
		}
	}
}

func TestInstallExtPageNeedsTheDigestOfWhatWasChecked(t *testing.T) {
	root := t.TempDir()
	src := goodFolder(t)
	digest := previewOK(t, src).Digest
	for _, d := range []string{"", "abc"} {
		if _, err := InstallExtPage(root, src, d); err == nil {
			t.Errorf("installed with digest %q", d)
		}
	}
	// the folder changes after the check: the user approved other files
	if err := os.WriteFile(filepath.Join(src, "logic.js"), []byte("fetch('/api/x')"), 0o644); err != nil {
		t.Fatal(err)
	}
	if _, err := InstallExtPage(root, src, digest); err == nil || !strings.Contains(err.Error(), "check it again") {
		t.Errorf("a changed folder was installed: %v", err)
	}
	if _, err := os.Stat(filepath.Join(root, ExtPagesDir, "hello")); err == nil {
		t.Error("files were written for a refused install")
	}
	if _, err := os.Stat(filepath.Join(root, ExtModulesFile)); err == nil {
		t.Error("the list was written for a refused install")
	}
}

func TestInstallExtPageReplacesTheSameIDAndRefusesAFolderWithProblems(t *testing.T) {
	root := t.TempDir()
	src := goodFolder(t)
	if _, err := InstallExtPage(root, src, previewOK(t, src).Digest); err != nil {
		t.Fatal(err)
	}
	src2 := builtFolder(t, map[string]string{"extension.json": strings.Replace(goodRecord, `"Hello"`, `"Hello 2"`, 1), "page.json": goodPage})
	if _, err := InstallExtPage(root, src2, previewOK(t, src2).Digest); err != nil {
		t.Fatal(err)
	}
	list, _ := ListExtPages(root)
	if len(list) != 1 || list[0].Name != "Hello 2" || list[0].HasLogic {
		t.Errorf("list after replacing: %+v", list)
	}
	if _, err := os.Stat(filepath.Join(root, ExtPagesDir, "hello", "logic.js")); err == nil {
		t.Error("the old logic.js stayed after the replacement")
	}
	bad := builtFolder(t, map[string]string{"extension.json": goodRecord})
	if _, err := InstallExtPage(root, bad, "x"); err == nil || !strings.Contains(err.Error(), "problems") {
		t.Errorf("a folder with problems: %v", err)
	}
}

func TestRemoveExtPageDeletesOnlyTheFolderItMade(t *testing.T) {
	root := t.TempDir()
	src := goodFolder(t)
	if _, err := InstallExtPage(root, src, previewOK(t, src).Digest); err != nil {
		t.Fatal(err)
	}
	// an entry pointing somewhere else, with files that must survive its removal
	other := filepath.Join(root, "somewhere", "else")
	if err := os.MkdirAll(other, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(other, "page.json"), []byte(goodPage), 0o644); err != nil {
		t.Fatal(err)
	}
	top, pages, _ := readRawPages(root)
	pages = append(pages, json.RawMessage(`{"id":"elsewhere","dir":"somewhere/else","page":"page.json","ext":{},"permissions":{"host":[],"logic":[]}}`))
	_ = setRawPages(top, pages)
	if err := writeRawTop(root, top); err != nil {
		t.Fatal(err)
	}

	if found, err := RemoveExtPage(root, "hello"); !found || err != nil {
		t.Fatalf("remove hello: %v %v", found, err)
	}
	if _, err := os.Stat(filepath.Join(root, ExtPagesDir, "hello")); err == nil {
		t.Error("its folder stayed")
	}
	if found, err := RemoveExtPage(root, "elsewhere"); !found || err != nil {
		t.Fatalf("remove elsewhere: %v %v", found, err)
	}
	if _, err := os.Stat(filepath.Join(other, "page.json")); err != nil {
		t.Error("a folder the installer did not make was deleted")
	}
	if found, _ := RemoveExtPage(root, "hello"); found {
		t.Error("removing twice said it was there")
	}
	if list, _ := ListExtPages(root); len(list) != 0 {
		t.Errorf("list: %+v", list)
	}
}

func TestListExtPagesSaysWhyAnEntryIsNotServed(t *testing.T) {
	root := t.TempDir()
	if err := os.WriteFile(filepath.Join(root, ExtModulesFile), []byte(`{"pages":[{"id":"gone","dir":"extensions-pages/gone","page":"page.json","ext":{},"permissions":{"host":[],"logic":[]}},"not an object"]}`), 0o644); err != nil {
		t.Fatal(err)
	}
	list, err := ListExtPages(root)
	if err != nil || len(list) != 2 {
		t.Fatalf("%v %+v", err, list)
	}
	if !strings.Contains(list[0].Problem, "folder is missing") || list[1].Problem == "" {
		t.Errorf("problems: %+v", list)
	}
}

func TestInstallExtPageKeepsTheSidebarPlacementAndWritesNoEmptyFields(t *testing.T) {
	root := t.TempDir()
	src := builtFolder(t, map[string]string{
		"extension.json": `{"id":"hello","name":"Hello","nav":{"group":"audio.cpp"},"ext":{},"permissions":{"host":[],"logic":[]}}`,
		"page.json":      goodPage,
	})
	pv := previewOK(t, src)
	if pv.Record.Nav == nil || pv.Record.Nav.Group != "audio.cpp" {
		t.Fatalf("preview lost the placement: %+v", pv.Record)
	}
	info, err := InstallExtPage(root, src, pv.Digest)
	if err != nil {
		t.Fatal(err)
	}
	if info.Nav == nil || info.Nav.Group != "audio.cpp" {
		t.Errorf("info: %+v", info)
	}
	data, _ := os.ReadFile(filepath.Join(root, ExtModulesFile))
	if !strings.Contains(string(data), `"group": "audio.cpp"`) {
		t.Errorf("the list does not hold the placement: %s", data)
	}
	// a page with no code and no pkg: the entry has no empty "logic" or "pkg" keys (permissions.logic is another key)
	_, pages, _ := readRawPages(root)
	var entry map[string]json.RawMessage
	if len(pages) != 1 || json.Unmarshal(pages[0], &entry) != nil {
		t.Fatalf("pages: %s", data)
	}
	for _, k := range []string{"logic", "pkg", "build"} {
		if _, has := entry[k]; has {
			t.Errorf("an empty %q was written: %s", k, pages[0])
		}
	}
	// a bad group is a problem in the check, not a surprise at load
	bad := builtFolder(t, map[string]string{"extension.json": `{"id":"hello","nav":{"group":"a\u0007b"}}`, "page.json": goodPage})
	pvBad, _ := PreviewExtPage(bad)
	if pvBad.OK || !strings.Contains(strings.Join(pvBad.Problems, "\n"), "nav.group") {
		t.Errorf("a bad group was accepted: %+v", pvBad.Problems)
	}
}
