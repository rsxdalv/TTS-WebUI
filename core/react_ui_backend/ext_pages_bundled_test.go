package react_ui_backend

import (
	"strings"
	"testing"
)

const bundledSite = ".venvs/tts_webui_extension.demo/Lib/site-packages/tts_webui_extension/demo/ui/"

func bundledRecord(id, extra string) string {
	return `{"id":"` + id + `","name":"Demo","ext":{"go":{"url":"/api/gradio/tortoise"},"own":{"url":"/tts_webui_extension.demo/run"}},"permissions":{"host":["state.patch"],"logic":[]}` + extra + `}`
}

func TestBundledPageOfAnInstalledExtensionIsListedWithItsOwnPackage(t *testing.T) {
	h, _ := extPagesServer(t, "", map[string]string{
		bundledSite + "extension.json": bundledRecord("demo-ui", ""),
		bundledSite + "page.json":      `{"schema":1}`,
	})
	m := listedPages(t, h)
	if len(m.Pages) != 1 || m.Pages[0].ID != "demo-ui" {
		t.Fatalf("pages: %+v", m.Pages)
	}
	body := pagesGet(h, "/ext-page/manifest.json").Body.String()
	for _, want := range []string{`"pkg":"tts_webui_extension.demo"`, `"bundled":true`} {
		if !strings.Contains(body, want) {
			t.Errorf("manifest lacks %s: %s", want, body)
		}
	}
	// the host serves the page from the package folder, and only the page (not the record)
	if rec := pagesGet(h, "/ext-page/files/demo-ui/page.json"); rec.Code != 200 {
		t.Errorf("page file: %d", rec.Code)
	}
	if rec := pagesGet(h, "/ext-page/files/demo-ui/extension.json"); rec.Code != 404 {
		t.Errorf("the record must not be served: %d", rec.Code)
	}
}

func TestBundledPageCannotNameAnotherExtensionsMountOrAnUnlistedRoute(t *testing.T) {
	cases := map[string]string{
		"another package":   bundledRecord("demo-ui", `,"pkg":"tts_webui_extension.other"`),
		"an unlisted route": strings.Replace(bundledRecord("demo-ui", ""), `/api/gradio/tortoise"`, `/api/extensions/uninstall"`, 1),
		"another mount":     strings.Replace(bundledRecord("demo-ui", ""), `/tts_webui_extension.demo/run`, `/tts_webui_extension.other/run`, 1),
		"an unknown key":    bundledRecord("demo-ui", `,"permisions":{}`),
		"a bad id":          bundledRecord("Demo UI", ""),
	}
	for name, rec := range cases {
		h, _ := extPagesServer(t, "", map[string]string{bundledSite + "extension.json": rec, bundledSite + "page.json": `{"schema":1}`})
		if m := listedPages(t, h); len(m.Pages) != 0 {
			t.Errorf("%s: the page was served: %+v", name, m.Pages)
		}
	}
}

func TestAPageInstalledByHandWinsOverABundledOneWithTheSameID(t *testing.T) {
	files := map[string]string{
		bundledSite + "extension.json": bundledRecord("hello", ""),
		bundledSite + "page.json":      `{"schema":1}`,
	}
	for k, v := range pageFiles {
		files[k] = v
	}
	h, _ := extPagesServer(t, `{"pages":[{"id":"hello",`+goodFiles+`,"ext":{},"permissions":{"host":[],"logic":[]}}]}`, files)
	body := pagesGet(h, "/ext-page/manifest.json").Body.String()
	if strings.Count(body, `"id":"hello"`) != 1 || strings.Contains(body, `"bundled":true`) {
		t.Fatalf("the installed page must win: %s", body)
	}
}

func TestTheListFileCannotMarkAPageAsBundled(t *testing.T) {
	h, _ := extPagesServer(t, `{"pages":[{"id":"hello","bundled":true,`+goodFiles+`,"ext":{},"permissions":{"host":[],"logic":[]}}]}`, pageFiles)
	if body := pagesGet(h, "/ext-page/manifest.json").Body.String(); strings.Contains(body, `"bundled":true`) || !strings.Contains(body, `"id":"hello"`) {
		t.Fatalf("the list file marked its own page as bundled: %s", body)
	}
}

func TestInstallerListShowsABundledPage(t *testing.T) {
	_, root := extPagesServer(t, "", map[string]string{bundledSite + "extension.json": bundledRecord("demo-ui", ""), bundledSite + "page.json": `{"schema":1}`})
	list, err := ListExtPages(root)
	if err != nil {
		t.Fatal(err)
	}
	if len(list) != 1 || !list[0].Bundled || list[0].Problem != "" || list[0].Pkg != "tts_webui_extension.demo" {
		t.Fatalf("list: %+v", list)
	}
}

func TestADisabledExtensionsBundledPageIsNotListed(t *testing.T) {
	h, _ := extPagesServer(t, "", map[string]string{
		bundledSite + "extension.json": bundledRecord("demo-ui", ""),
		bundledSite + "page.json":      `{"schema":1}`,
		"config.json":                  `{"extensions":{"disabled":["tts_webui_extension.demo",7]}}`,
	})
	if m := listedPages(t, h); len(m.Pages) != 0 {
		t.Fatalf("a disabled extension's page was listed: %+v", m.Pages)
	}
}
