package react_ui_backend

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// extPagesServer is the handler mounted the way the claim does, on a temp install root.
func extPagesServer(t *testing.T, manifest string, files map[string]string) (http.Handler, string) {
	t.Helper()
	root := t.TempDir()
	for name, body := range files {
		p := filepath.Join(root, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	if manifest != "" {
		if err := os.WriteFile(filepath.Join(root, ExtModulesFile), []byte(manifest), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	mux := http.NewServeMux()
	h := newExtPages(root)
	mux.Handle("GET /ext-page/manifest.json", h)
	mux.Handle("GET /ext-page/files/{id}/{file}", h)
	return mux, root
}

func pagesGet(h http.Handler, target string) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest("GET", target, nil))
	return rec
}

type manifestPages struct {
	Pages []struct {
		ID          string                     `json:"id"`
		Page        string                     `json:"page"`
		Logic       string                     `json:"logic"`
		Ext         map[string]extPageEndpoint `json:"ext"`
		Permissions extPagePermissions         `json:"permissions"`
	} `json:"pages"`
}

func listedPages(t *testing.T, h http.Handler) manifestPages {
	t.Helper()
	rec := pagesGet(h, "/ext-page/manifest.json")
	if rec.Code != 200 {
		t.Fatalf("manifest: %d", rec.Code)
	}
	var m manifestPages
	if err := json.Unmarshal(rec.Body.Bytes(), &m); err != nil {
		t.Fatal(err)
	}
	return m
}

const goodFiles = `"dir":"extensions-ui/hello","page":"page.json","logic":"logic.js"`

var pageFiles = map[string]string{
	"extensions-ui/hello/page.json": `{"schema":1}`,
	"extensions-ui/hello/logic.js":  `tts.define({fns:{}})`,
	"extensions-ui/hello/secret.js": `// not served`,
}

func TestExtPagesManifestListsAGoodEntryWithItsFileURLs(t *testing.T) {
	h, _ := extPagesServer(t, `{"pages":[{"id":"hello","name":"Hello",`+goodFiles+`,"pkg":"tts_webui_extension.hello",
		"ext":{"generate":{"url":"/tts_webui_extension.hello/generate"},"priv":{"url":"/api/go-data/privileges","method":"GET"}},
		"permissions":{"host":["history.add"],"logic":["ext.call"]}}]}`, pageFiles)
	m := listedPages(t, h)
	if len(m.Pages) != 1 {
		t.Fatalf("pages: %+v", m.Pages)
	}
	p := m.Pages[0]
	if !strings.HasPrefix(p.Page, "/ext-page/files/hello/page.json?v=") || !strings.HasPrefix(p.Logic, "/ext-page/files/hello/logic.js?v=") {
		t.Errorf("urls: %q %q", p.Page, p.Logic)
	}
	if p.Ext["generate"].Method != "POST" || p.Ext["priv"].Method != "GET" {
		t.Errorf("methods default to POST: %+v", p.Ext)
	}
	if len(p.Permissions.Host) != 1 || len(p.Permissions.Logic) != 1 {
		t.Errorf("permissions: %+v", p.Permissions)
	}
	if rec := pagesGet(h, strings.SplitN(p.Page, "?", 2)[0]); rec.Code != 200 || rec.Header().Get("Content-Type") != "application/json" || rec.Header().Get("X-Content-Type-Options") != "nosniff" {
		t.Errorf("page file: %d %v", rec.Code, rec.Header())
	}
	if rec := pagesGet(h, "/ext-page/files/hello/logic.js"); rec.Code != 200 || !strings.HasPrefix(rec.Header().Get("Content-Type"), "text/javascript") {
		t.Errorf("logic file: %d %v", rec.Code, rec.Header())
	}
}

func TestExtPagesNoManifestOrBadJSONIsAnEmptyList(t *testing.T) {
	for _, manifest := range []string{"", "not json", `{"pages":"x"}`} {
		h, _ := extPagesServer(t, manifest, nil)
		if m := listedPages(t, h); len(m.Pages) != 0 {
			t.Errorf("%q listed %v", manifest, m.Pages)
		}
	}
}

func TestExtPagesServesOnlyTheTwoNamedFiles(t *testing.T) {
	h, _ := extPagesServer(t, `{"pages":[{"id":"hello",`+goodFiles+`}]}`, pageFiles)
	for _, target := range []string{
		"/ext-page/files/hello/secret.js",   // in the folder, not named
		"/ext-page/files/hello/nope.json",   // missing
		"/ext-page/files/other/page.json",   // another id
		"/ext-page/files/hello/.hidden.js",  // hidden
		"/ext-page/files/hello/..%2fx.json", // encoded dot segments never reach the folder
	} {
		if rec := pagesGet(h, target); rec.Code != 404 {
			t.Errorf("%s: %d, want 404", target, rec.Code)
		}
	}
}

func TestExtPagesLeavesOutABadEntryAndKeepsTheRest(t *testing.T) {
	bad := []string{
		`{"id":"Bad Id",` + goodFiles + `}`,
		`{"id":"dots","dir":"../outside","page":"page.json"}`,
		`{"id":"abs","dir":"/etc","page":"page.json"}`,
		`{"id":"nopage","dir":"extensions-ui/hello","page":"missing.json"}`,
		`{"id":"wrongtype","dir":"extensions-ui/hello","page":"logic.js"}`,
		`{"id":"wronglogic","dir":"extensions-ui/hello","page":"page.json","logic":"page.json"}`,
	}
	good := `{"id":"good",` + goodFiles + `}`
	h, _ := extPagesServer(t, `{"pages":[`+strings.Join(bad, ",")+`,`+good+`]}`, pageFiles)
	m := listedPages(t, h)
	if len(m.Pages) != 1 || m.Pages[0].ID != "good" {
		t.Fatalf("pages: %+v", m.Pages)
	}
}

func TestExtPagesRefusesAnEndpointOutsideTheExtensionsOwnMount(t *testing.T) {
	cases := map[string]bool{
		`"ext":{"a":{"url":"/pkg.x/run"}}`:                                          true,  // under /<pkg>/
		`"ext":{"a":{"url":"/api/go-data/privileges","method":"GET"}}`:              true,  // a route the host lists
		`"ext":{"a":{"url":"/api/go-data/privileges","method":"POST"}}`:             false, // the list is by method too
		`"ext":{"a":{"url":"/api/go-data/audiocpp/status","method":"GET"}}`:         true,  // audio.cpp, as the host lists it
		`"ext":{"a":{"url":"/api/go-data/audiocpp/speech"}}`:                        true,
		`"ext":{"a":{"url":"/api/go-data/audiocpp/cancel","method":"POST"}}`:        true,
		`"ext":{"a":{"url":"/api/go-data/audiocpp/status","method":"POST"}}`:        false, // the wrong method for that route
		`"ext":{"a":{"url":"/api/go-data/audiocpp/speech","method":"GET"}}`:         false,
		`"ext":{"a":{"url":"/api/go-data/audiocpp/other"}}`:                         false, // a route next to the listed ones is not listed
		`"ext":{"a":{"url":"/api/gradio/tortoise"}}`:                                true,  // Tortoise's one-call routes, as the host lists them
		`"ext":{"a":{"url":"/api/gradio/tortoise_refresh_voices","method":"POST"}}`: true,
		`"ext":{"a":{"url":"/api/gradio/tortoise","method":"GET"}}`:                 false, // the wrong method for that route
		`"ext":{"a":{"url":"/api/gradio/kokoro_generate"}}`:                         true,  // Kokoro's one-call route
		`"ext":{"a":{"url":"/api/gradio/kokoro_generate","method":"GET"}}`:          false, // the wrong method for that route
		`"ext":{"a":{"url":"/api/gradio/mms"}}`:                                     true,  // MMS
		`"ext":{"a":{"url":"/api/gradio/mms_unload_model","method":"POST"}}`:        true,
		`"ext":{"a":{"url":"/api/gradio/mms","method":"GET"}}`:                      false, // the wrong method for that route
		`"ext":{"a":{"url":"/api/gradio/chatterbox_tts"}}`:                          true,  // Chatterbox
		`"ext":{"a":{"url":"/api/gradio/chatterbox_unload_model","method":"POST"}}`: true,
		`"ext":{"a":{"url":"/api/gradio/chatterbox_tts","method":"GET"}}`:           false, // the wrong method for that route
		`"ext":{"a":{"url":"/api/gradio/maha"}}`:                                    true,  // Maha TTS
		`"ext":{"a":{"url":"/api/gradio/maha_tts_unload_model","method":"POST"}}`:   true,
		`"ext":{"a":{"url":"/api/gradio/maha","method":"GET"}}`:                     false, // the wrong method for that route
		`"ext":{"a":{"url":"/api/gradio/vall_e_x_generate"}}`:                       true,  // VALL-E X
		`"ext":{"a":{"url":"/api/gradio/vall_e_x_tokenize","method":"POST"}}`:       true,
		`"ext":{"a":{"url":"/api/gradio/vall_e_x_split_text_into_sentences"}}`:      true,
		`"ext":{"a":{"url":"/api/gradio/vall_e_x_generate","method":"GET"}}`:        false, // the wrong method for that route
		`"ext":{"a":{"url":"/api/gradio/stable_audio_generate"}}`:                   true,  // Stable Audio's one-call route
		`"ext":{"a":{"url":"/api/gradio/stable_audio_generate","method":"GET"}}`:    false,
		`"ext":{"a":{"url":"/api/gradio/magnet"}}`:                                  true,  // Magnet
		`"ext":{"a":{"url":"/api/gradio/magnet","method":"GET"}}`:                   false, // the wrong method for that route
		`"ext":{"a":{"url":"/api/gradio/musicgen"}}`:                                true,  // Musicgen's one-call route
		`"ext":{"a":{"url":"/api/gradio/musicgen","method":"GET"}}`:                 false, // the wrong method for that route
		`"ext":{"a":{"url":"/api/gradio/ace_step_infer"}}`:                          true,  // ACE-Step
		`"ext":{"a":{"url":"/api/gradio/ace_step_infer","method":"GET"}}`:           false, // the wrong method for that route
		`"ext":{"a":{"url":"/api/gradio/ace_music_flash_generate"}}`:                true,  // ACE Music v1 Flash
		`"ext":{"a":{"url":"/api/gradio/ace_music_flash_generate","method":"GET"}}`: false, // the wrong method for that route
		`"ext":{"a":{"url":"/api/gradio/demucs_stems"}}`:                            true,  // Demucs
		`"ext":{"a":{"url":"/api/gradio/demucs_stems","method":"GET"}}`:             false, // the wrong method for that route
		`"ext":{"a":{"url":"/api/gradio/demucs"}}`:                                  false, // the raw route is not listed
		`"ext":{"a":{"url":"/api/gradio/vocos_wav"}}`:                               true,  // Vocos
		`"ext":{"a":{"url":"/api/gradio/vocos_npz"}}`:                               true,
		`"ext":{"a":{"url":"/api/gradio/encodec_decode","method":"POST"}}`:          true,
		`"ext":{"a":{"url":"/api/gradio/vocos_wav","method":"GET"}}`:                false, // the wrong method for that route
		`"ext":{"a":{"url":"/api/gradio/rvc"}}`:                                     true,  // RVC
		`"ext":{"a":{"url":"/api/gradio/rvc_model_reload","method":"POST"}}`:        true,
		`"ext":{"a":{"url":"/api/gradio/rvc_index_open","method":"POST"}}`:          true,
		`"ext":{"a":{"url":"/api/gradio/rvc","method":"GET"}}`:                      false, // the wrong method for that route
		`"ext":{"a":{"url":"/api/gradio/open_folder"}}`:                             true,  // the confined folder opener
		`"ext":{"a":{"url":"/api/gradio/bark"}}`:                                    true,  // Bark
		`"ext":{"a":{"url":"/api/gradio/reload_old_generation_dropdown"}}`:          true,
		`"ext":{"a":{"url":"/api/gradio/bark_voice_generate","method":"POST"}}`:     true,
		`"ext":{"a":{"url":"/api/gradio/save_config_bark"}}`:                        true,
		`"ext":{"a":{"url":"/api/go-data/bark-voices","method":"GET"}}`:             true,
		`"ext":{"a":{"url":"/api/go-data/outputs-save-voice"}}`:                     true,
		`"ext":{"a":{"url":"/api/gradio/bark","method":"GET"}}`:                     false, // the wrong method for that route
		`"ext":{"a":{"url":"/api/gradio/bark_favorite"}}`:                           false, // another route of the engine is not listed
		`"ext":{"a":{"url":"/api/go-data/outputs-delete"}}`:                         false, // the generations' other writes are not listed
		`"ext":{"a":{"url":"/api/extensions/uninstall"}}`:                           false, // the host's own space
		`"ext":{"a":{"url":"/other.pkg/run"}}`:                                      false, // another extension's mount
		`"ext":{"a":{"url":"//evil.test/pkg.x/run"}}`:                               false,
		`"ext":{"a":{"url":"https://evil.test/pkg.x/run"}}`:                         false,
		`"ext":{"a":{"url":"/pkg.x/../api/x"}}`:                                     false,
		`"ext":{"a":{"url":"/pkg.x/%2e%2e/api/x"}}`:                                 false,
		`"ext":{"a":{"url":"/pkg.x/run?x=1"}}`:                                      false,
		`"ext":{"a":{"url":"/pkg.x//run"}}`:                                         false,
		`"ext":{"a":{"url":"/pkg.x/run","method":"DELETE"}}`:                        false,
		`"ext":{"a b":{"url":"/pkg.x/run"}}`:                                        false,
		`"ext":{"a":{"url":"/pkg.x/run","omit":["bad key"]}}`:                       false,
	}
	for ext, want := range cases {
		h, _ := extPagesServer(t, `{"pages":[{"id":"p",`+goodFiles+`,"pkg":"pkg.x",`+ext+`}]}`, pageFiles)
		if got := len(listedPages(t, h).Pages) == 1; got != want {
			t.Errorf("%s: listed=%v, want %v", ext, got, want)
		}
	}
	// without a pkg there is no mount to map into, only the host's list
	h, _ := extPagesServer(t, `{"pages":[{"id":"p",`+goodFiles+`,"ext":{"a":{"url":"/pkg.x/run"}}}]}`, pageFiles)
	if len(listedPages(t, h).Pages) != 0 {
		t.Error("an endpoint without a pkg was listed")
	}
	// "api" is the host's name space, never an extension's mount
	h, _ = extPagesServer(t, `{"pages":[{"id":"p",`+goodFiles+`,"pkg":"api","ext":{"a":{"url":"/api/x"}}}]}`, pageFiles)
	if len(listedPages(t, h).Pages) != 0 {
		t.Error("pkg api was accepted")
	}
}

func TestExtPagesRefusesABadPermissionName(t *testing.T) {
	h, _ := extPagesServer(t, `{"pages":[{"id":"p",`+goodFiles+`,"permissions":{"host":["ok.name"],"logic":["has space"]}}]}`, pageFiles)
	if len(listedPages(t, h).Pages) != 0 {
		t.Error("a bad permission name was accepted")
	}
}

func TestExtPagesRefusesAFileOverTheSizeLimit(t *testing.T) {
	files := map[string]string{
		"extensions-ui/big/page.json": `{"schema":1,"pad":"` + strings.Repeat("x", extPageMaxBytes) + `"}`,
	}
	h, _ := extPagesServer(t, `{"pages":[{"id":"big","dir":"extensions-ui/big","page":"page.json"}]}`, files)
	if len(listedPages(t, h).Pages) != 0 {
		t.Error("an oversize page was listed")
	}
}

func TestExtPagesDoesNotFollowASymlinkOutOfTheFolder(t *testing.T) {
	h, root := extPagesServer(t, `{"pages":[{"id":"link","dir":"extensions-ui/link","page":"page.json"}]}`, map[string]string{"outside/secret.json": `{"s":1}`})
	dir := filepath.Join(root, "extensions-ui", "link")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(filepath.Join(root, "outside", "secret.json"), filepath.Join(dir, "page.json")); err != nil {
		t.Skip("no symlinks here:", err)
	}
	if len(listedPages(t, h).Pages) != 0 {
		t.Error("a page that is a symlink out of its folder was listed")
	}
	if rec := pagesGet(h, "/ext-page/files/link/page.json"); rec.Code != 404 {
		t.Errorf("served through a symlink: %d", rec.Code)
	}
}

func TestExtPagesTheModulesListIgnoresPagesAndTheReverse(t *testing.T) {
	// one file holds both keys; each side reads its own
	manifest := `{"modules":[{"id":"mod","dir":"extensions-ui/hello","entry":"logic.js","host_api":1}],"pages":[{"id":"pg",` + goodFiles + `}]}`
	h, root := extPagesServer(t, manifest, pageFiles)
	if m := listedPages(t, h); len(m.Pages) != 1 || m.Pages[0].ID != "pg" {
		t.Errorf("pages: %+v", m.Pages)
	}
	mods := (&extModules{root: root}).read()
	if len(mods) != 1 || mods[0].ID != "mod" {
		t.Errorf("modules: %+v", mods)
	}
}

func TestExtPagesManifestCarriesNavAndRefusesABadGroup(t *testing.T) {
	h, _ := extPagesServer(t, `{"pages":[{"id":"a",`+goodFiles+`,"nav":{"group":"audio.cpp"}},{"id":"b",`+goodFiles+`,"nav":{"group":"has\u0007bell"}},{"id":"c",`+goodFiles+`,"nav":{"group":"`+strings.Repeat("x", 61)+`"}}]}`, pageFiles)
	rec := pagesGet(h, "/ext-page/manifest.json")
	var m struct {
		Pages []struct {
			ID  string `json:"id"`
			Nav *struct {
				Group string `json:"group"`
			} `json:"nav"`
		} `json:"pages"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &m); err != nil {
		t.Fatal(err)
	}
	if len(m.Pages) != 1 || m.Pages[0].ID != "a" || m.Pages[0].Nav == nil || m.Pages[0].Nav.Group != "audio.cpp" {
		t.Fatalf("pages: %s", rec.Body)
	}
}
