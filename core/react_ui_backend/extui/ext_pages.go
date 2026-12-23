// Package extui is what extensions and add-ons put into the React UI: their pages (/ext-page/), add-on modules and
// frames (/ext-ui/), installing and removing both, and the MCP server's view of the pages. react_ui_backend mounts it.
package extui

// Serving the pages that extensions bring (lane A pages with lane B logic,
// documentation/core-rewrite/EXT-PAGES.md). Unlike an add-on module (ext_modules.go),
// a page is data the host draws and checks itself, and its logic runs in a sandbox
// with no network, so it is untrusted code. It is listed in the same file as the
// modules, under its own key, <root>/extensions.frontend.json:
//
//	{"pages":[{"id":"hello","name":"Hello","dir":"extensions-ui/hello",
//	           "page":"page.json","logic":"logic.js","pkg":"tts_webui_extension.hello",
//	           "ext":{"generate":{"url":"/tts_webui_extension.hello/generate","method":"POST"}},
//	           "permissions":{"host":["history.add"],"logic":["ext.call"]}}]}
//
// The entry is the record of what the user approved when the page was installed.
// The page file never names a URL: its `ext:` functions go where this entry says,
// and the entry may only name an endpoint under the extension's own mount
// (/<pkg>/...) or one the host lists for pages (extPageHostEndpoints). The page
// can call nothing else, whatever it asks for.
//
// GET /ext-page/manifest.json answers the usable entries with the URLs of their
// two files. GET /ext-page/files/<id>/<file> serves exactly the page file and the
// logic file the entry names, not the rest of the folder.

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"unicode"
)

// extPageMaxBytes is the most a page file or a logic file may be (the same as the
// page format's own limit, 256 KiB).
const extPageMaxBytes = 256 * 1024

var (
	extPageFnName    = regexp.MustCompile(`^[A-Za-z_][A-Za-z0-9_]{0,63}$`)
	extPagePermName  = regexp.MustCompile(`^[A-Za-z_][A-Za-z0-9_.-]{0,127}$`)
	extPagePkgName   = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$`)
	extPageURLRunes  = regexp.MustCompile(`^[A-Za-z0-9._~!$&'()*+,;=:@%/-]+$`)
	extPageMethodSet = map[string]bool{"GET": true, "POST": true}
)

// extPageHostEndpoints are the routes of the host itself that a page's `ext:` function may be mapped to, each
// as "METHOD /path". A short list on purpose: an endpoint here is something any page the user installs can call.
var extPageHostEndpoints = map[string]bool{
	"GET /api/go-data/privileges": true,
	// audio.cpp (core_audiocpp.go): what is installed, make a clip, cancel it. A page with no backend of its own, a UI for
	// audio.cpp, is only a record that maps its functions to these. Anyone who can reach the app can already call them.
	"GET /api/go-data/audiocpp/status":  true,
	"POST /api/go-data/audiocpp/speech": true,
	"POST /api/go-data/audiocpp/cancel": true,
	// Tortoise (gradio.go, gradioEndpoints): the app's own one-call routes to the Tortoise engine, whichever backend
	// answers them. The extension's own mount is Gradio's two-step call API, which a page's one `ext:` call cannot make.
	"POST /api/gradio/tortoise":                true,
	"POST /api/gradio/tortoise_refresh_voices": true,
	"POST /api/gradio/tortoise_refresh_models": true,
	"POST /api/gradio/tortoise_unload_model":   true,
	// Kokoro: the one-call route the built-in Kokoro page and the workflow graphs use (an engine start on demand included).
	"POST /api/gradio/kokoro_generate": true,
	// MMS: generate, and unload the engine's model.
	"POST /api/gradio/mms":              true,
	"POST /api/gradio/mms_unload_model": true,
	// Chatterbox: generate, and unload the engine's model.
	"POST /api/gradio/chatterbox_tts":          true,
	"POST /api/gradio/chatterbox_unload_model": true,
	// Maha TTS: generate, its speakers, and unload the engine's model.
	"POST /api/gradio/maha":                    true,
	"POST /api/gradio/maha_tts_refresh_voices": true,
	"POST /api/gradio/maha_tts_unload_model":   true,
	// VALL-E X: generate, and the two previews (tokens, sentences) of the built-in page.
	"POST /api/gradio/vall_e_x_generate":                  true,
	"POST /api/gradio/vall_e_x_tokenize":                  true,
	"POST /api/gradio/vall_e_x_split_text_into_sentences": true,
	// Stable Audio: generate, and the model controls (status, load, unload, download).
	"POST /api/gradio/stable_audio_generate":     true,
	"POST /api/gradio/stable_audio_status":       true,
	"POST /api/gradio/stable_audio_load_model":   true,
	"POST /api/gradio/stable_audio_unload_model": true,
	"POST /api/gradio/stable_audio_download":     true,
	// TangoFlux: generate (non-commercial research weights).
	"POST /api/gradio/tangoflux_generate": true,
	// MMAudio: generate (non-commercial weights).
	"POST /api/gradio/mmaudio_generate": true,
	// Kyutai TTS: generate (the voice is a name of kyutai/tts-voices; nothing takes the user's audio).
	"POST /api/gradio/kyutai_tts_generate": true,
	// Orpheus TTS: generate (eight fixed voices; nothing takes the user's audio).
	"POST /api/gradio/orpheus_tts_generate":     true,
	"POST /api/gradio/orpheus_tts_unload_model": true,
	// Magnet (Audiocraft): the one-call route the built-in Magnet page and the workflow graphs use.
	"POST /api/gradio/magnet": true,
	// Musicgen: generate (the audiocraft engine's route; the melody may be a local_cache_file).
	"POST /api/gradio/musicgen": true,
	// ACE-Step: the one-call route the built-in page uses.
	"POST /api/gradio/ace_step_infer": true,
	// ACE Music v1 Flash: generate (a song from a caption and lyrics, through the upstream acemusic service).
	"POST /api/gradio/ace_music_flash_generate": true,
	// Demucs: the one-call route that answers the stems as history items ({audio, typeName}).
	"POST /api/gradio/demucs_stems": true,
	// UltraSinger: karaoke files from a song the user uploaded (the audio is a local_cache_file).
	"POST /api/gradio/ultrasinger_generate": true,
	// Vocos (one page, two tabs): the wav restore, the NPZ restore, and the Encodec decode of the NPZ tab.
	"POST /api/gradio/vocos_wav":      true,
	"POST /api/gradio/vocos_npz":      true,
	"POST /api/gradio/encodec_decode": true,
	// Bark (one page, four tabs): generate; the voice menus (the generations' .npz files); make a voice from audio and load the tokenizer
	// it uses; the saved model settings; the Voices list; copy a generation's voice into voices/. (encodec_decode, above, plays a voice.)
	"POST /api/gradio/bark":                           true,
	"POST /api/gradio/reload_old_generation_dropdown": true,
	"POST /api/gradio/bark_voice_generate":            true,
	"POST /api/gradio/bark_voice_tokenizer_load":      true,
	"POST /api/gradio/get_config_bark":                true,
	"POST /api/gradio/save_config_bark":               true,
	"GET /api/go-data/bark-voices":                    true,
	"POST /api/go-data/outputs-save-voice":            true,
	// RVC: convert, the model and index lists, and the engine's own buttons that open their folders.
	"POST /api/gradio/rvc":              true,
	"POST /api/gradio/rvc_model_reload": true,
	"POST /api/gradio/rvc_index_reload": true,
	"POST /api/gradio/rvc_model_open":   true,
	"POST /api/gradio/rvc_index_open":   true,
	// open_folder (gradio/gradio_open_folders.go): the pages' "open folder" buttons. The path is confined to the install folder and
	// only a loopback request opens a window.
	"POST /api/gradio/open_folder": true,
}

type extPageEndpoint struct {
	URL    string   `json:"url"`
	Method string   `json:"method,omitempty"`
	Omit   []string `json:"omit,omitempty"`
}

// extPageNav says where the page shows in the sidebar. Group is the text of a top-level menu entry to put it under (for example
// "audio.cpp"); none, or one the menu lacks, puts it at the end of the menu. It is placement, not a permission.
type extPageNav struct {
	Group string `json:"group,omitempty"`
}

type extPagePermissions struct {
	// Host are the `host:` capabilities the page may use (history.add, state.patch, ...).
	Host []string `json:"host"`
	// Logic are the capabilities its sandboxed code may ask for (ext.call, ...).
	Logic []string `json:"logic"`
}

type extPageEntry struct {
	ID          string                     `json:"id"`
	Name        string                     `json:"name"`
	Dir         string                     `json:"dir"`
	Page        string                     `json:"page"`
	Logic       string                     `json:"logic,omitempty"`
	Pkg         string                     `json:"pkg,omitempty"`
	Ext         map[string]extPageEndpoint `json:"ext"`
	Permissions extPagePermissions         `json:"permissions"`
	Nav         *extPageNav                `json:"nav,omitempty"`
	Build       string                     `json:"build,omitempty"`
	// Bundled marks a page an installed extension carries in its own package (ext_pages_bundled.go); it is never in the list file.
	Bundled bool `json:"bundled,omitempty"`
}

type extPagesFile struct {
	Pages []extPageEntry `json:"pages"`
}

type extManifestPage struct {
	ID          string                     `json:"id"`
	Name        string                     `json:"name,omitempty"`
	Page        string                     `json:"page"`
	Logic       string                     `json:"logic,omitempty"`
	Pkg         string                     `json:"pkg,omitempty"`
	Ext         map[string]extPageEndpoint `json:"ext"`
	Permissions extPagePermissions         `json:"permissions"`
	Nav         *extPageNav                `json:"nav,omitempty"`
	Build       string                     `json:"build,omitempty"`
	Bundled     bool                       `json:"bundled,omitempty"`
}

type extPages struct{ root string }

// NewPages serves the extension pages under root (/ext-page/).
func NewPages(root string) http.Handler { return &extPages{root: root} }

// read returns the usable entries. An entry that is wrong in any part is left out whole (an approval record that
// does not hold is not run in part), and one bad entry hides nobody else. A missing or unreadable file is an empty list.
func (p *extPages) read() []extPageEntry {
	var f extPagesFile
	if data, err := os.ReadFile(filepath.Join(p.root, ExtModulesFile)); err == nil && json.Unmarshal(data, &f) != nil {
		f = extPagesFile{}
	}
	var out []extPageEntry
	seen := map[string]bool{}
	for _, e := range f.Pages {
		e.Bundled = false // the list file cannot claim to be an extension's own page
		if p.problem(&e) != "" || seen[e.ID] {
			continue
		}
		seen[e.ID] = true
		out = append(out, e)
	}
	// The pages installed extensions carry come after: one the user installed by hand with the same id wins.
	for _, e := range p.bundled() {
		if !seen[e.ID] {
			seen[e.ID] = true
			out = append(out, e)
		}
	}
	return out
}

// problem says why an entry is not served, or "" when it is: the one place the rules above are applied (the list the
// pages are served from and the list the installer shows both use it).
func (p *extPages) problem(e *extPageEntry) string {
	if !extModuleID.MatchString(e.ID) {
		return "the id is not lowercase letters, digits, . _ -"
	}
	dir, ok := (&extModules{root: p.root}).resolveDir(e.Dir)
	if !ok {
		return "the folder is missing or outside the install root"
	}
	if !p.fileOK(dir, e.Page, ".json", true) {
		return "the page file is missing, not a .json file, a link out of its folder, or over 256 KiB"
	}
	if !p.fileOK(dir, e.Logic, ".js", false) {
		return "the logic file is not a .js file, is missing, a link out of its folder, or over 256 KiB"
	}
	if !validExtPageEntry(e) {
		return "an endpoint or a permission name in the record is not allowed"
	}
	return ""
}

// fileOK reports whether rel names a regular file of the allowed type inside dir (no symlink out), within the size limit.
// An empty name is fine when the file is optional.
func (p *extPages) fileOK(dir, rel, ext string, required bool) bool {
	if rel == "" {
		return !required
	}
	if !validModuleFile(rel) || !strings.EqualFold(path.Ext(rel), ext) {
		return false
	}
	real, ok := resolveInside(dir, rel)
	if !ok {
		return false
	}
	st, err := os.Stat(real)
	return err == nil && st.Mode().IsRegular() && st.Size() <= extPageMaxBytes
}

// resolveInside returns the real path of dir/rel when it stays inside dir (symlinks resolved).
func resolveInside(dir, rel string) (string, bool) {
	real, err := filepath.EvalSymlinks(filepath.Join(dir, filepath.FromSlash(rel)))
	if err != nil {
		return "", false
	}
	r, err := filepath.Rel(dir, real)
	if err != nil || r == ".." || strings.HasPrefix(r, ".."+string(filepath.Separator)) {
		return "", false
	}
	return real, true
}

// extPageEntryProblems lists what is wrong with the record of a page, in words an installer can show; empty when it is fine.
func extPageEntryProblems(e *extPageEntry) []string {
	var out []string
	if e.Pkg != "" && !extPagePkgName.MatchString(e.Pkg) {
		out = append(out, "pkg is not a package name")
	}
	for fn, ep := range e.Ext {
		if !extPageFnName.MatchString(fn) {
			out = append(out, fmt.Sprintf("ext.%q is not a function name (letters, digits, _)", fn))
			continue
		}
		method := ep.Method
		if method == "" {
			method = "POST"
		}
		if !extPageMethodSet[method] {
			out = append(out, fmt.Sprintf("ext.%s: the method must be GET or POST", fn))
		} else if !extPageEndpointAllowed(e.Pkg, method, ep.URL) {
			out = append(out, fmt.Sprintf("ext.%s: %s %s is not allowed: an endpoint must be a plain path under /<pkg>/ (the extension's own mount, so pkg must be set) or one of the routes the host lists for pages", fn, method, ep.URL))
		}
		for _, o := range ep.Omit {
			if !extPageFnName.MatchString(o) {
				out = append(out, fmt.Sprintf("ext.%s: omit has a bad field name", fn))
			}
		}
	}
	for what, list := range map[string][]string{"permissions.host": e.Permissions.Host, "permissions.logic": e.Permissions.Logic} {
		if len(list) > 64 {
			out = append(out, what+" has more than 64 names")
			continue
		}
		for _, n := range list {
			if !extPagePermName.MatchString(n) {
				out = append(out, fmt.Sprintf("%s: %q is not a capability name", what, n))
			}
		}
	}
	if e.Nav != nil && (len(e.Nav.Group) > 60 || strings.IndexFunc(e.Nav.Group, unicode.IsControl) >= 0) {
		out = append(out, "nav.group is over 60 characters or has control characters")
	}
	sort.Strings(out)
	return out
}

func validExtPageEntry(e *extPageEntry) bool { return len(extPageEntryProblems(e)) == 0 }

// extPageEndpointAllowed: a clean absolute path with no query, fragment, dot segment or empty segment, that is either
// under the extension's own mount or one of the host's listed routes.
func extPageEndpointAllowed(pkg, method, u string) bool {
	if !strings.HasPrefix(u, "/") || strings.HasPrefix(u, "//") || !extPageURLRunes.MatchString(u) {
		return false
	}
	if strings.Contains(strings.ToLower(u), "%2e") || strings.Contains(strings.ToLower(u), "%2f") || strings.Contains(strings.ToLower(u), "%5c") {
		return false
	}
	for _, seg := range strings.Split(u[1:], "/") {
		if seg == "" || seg == "." || seg == ".." {
			return false
		}
	}
	if extPageHostEndpoints[method+" "+u] {
		return true
	}
	// "/api/..." is the host's own space: an extension's mount can never be there.
	return pkg != "" && pkg != "api" && strings.HasPrefix(u, "/"+pkg+"/")
}

func (p *extPages) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	switch {
	case r.URL.Path == "/ext-page/manifest.json":
		p.serveManifest(w)
	case strings.HasPrefix(r.URL.Path, "/ext-page/files/"):
		p.serveFile(w, r)
	default:
		http.NotFound(w, r)
	}
}

func (p *extPages) serveManifest(w http.ResponseWriter) {
	out := struct {
		Pages []extManifestPage `json:"pages"`
	}{Pages: []extManifestPage{}}
	mods := &extModules{root: p.root}
	for _, e := range p.read() {
		dir, _ := mods.resolveDir(e.Dir)
		m := extManifestPage{ID: e.ID, Name: e.Name, Pkg: e.Pkg, Ext: map[string]extPageEndpoint{}, Permissions: e.Permissions, Nav: e.Nav, Build: e.Build, Bundled: e.Bundled}
		if m.Permissions.Host == nil {
			m.Permissions.Host = []string{}
		}
		if m.Permissions.Logic == nil {
			m.Permissions.Logic = []string{}
		}
		for fn, ep := range e.Ext {
			if ep.Method == "" {
				ep.Method = "POST"
			}
			m.Ext[fn] = ep
		}
		m.Page = p.fileURL(e.ID, dir, e.Page)
		if e.Logic != "" {
			m.Logic = p.fileURL(e.ID, dir, e.Logic)
		}
		out.Pages = append(out.Pages, m)
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	_ = json.NewEncoder(w).Encode(out)
}

// fileURL is the URL of a page's file; the query is the file's modification time, so an updated page is a new URL.
func (p *extPages) fileURL(id, dir, rel string) string {
	u := "/ext-page/files/" + id + "/" + rel
	if st, err := os.Stat(filepath.Join(dir, filepath.FromSlash(rel))); err == nil {
		u += "?v=" + strconv.FormatInt(st.ModTime().UnixNano(), 36)
	}
	return u
}

func (p *extPages) serveFile(w http.ResponseWriter, r *http.Request) {
	id, file := r.PathValue("id"), r.PathValue("file")
	if !extModuleID.MatchString(id) || !validModuleFile(file) {
		http.NotFound(w, r)
		return
	}
	mods := &extModules{root: p.root}
	for _, e := range p.read() {
		if e.ID != id {
			continue
		}
		// Only the two files the entry names: the folder may hold anything else (sources, the build's leftovers).
		if file != e.Page && (e.Logic == "" || file != e.Logic) {
			break
		}
		dir, ok := mods.resolveDir(e.Dir)
		if !ok {
			break
		}
		real, ok := resolveInside(dir, file)
		if !ok {
			break
		}
		f, err := os.Open(real)
		if err != nil {
			break
		}
		defer f.Close()
		st, err := f.Stat()
		if err != nil || !st.Mode().IsRegular() || st.Size() > extPageMaxBytes {
			break
		}
		ct := "application/json"
		if strings.EqualFold(path.Ext(file), ".js") {
			ct = "text/javascript; charset=utf-8"
		}
		w.Header().Set("Content-Type", ct)
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cache-Control", "no-cache")
		http.ServeContent(w, r, "", st.ModTime(), f)
		return
	}
	http.NotFound(w, r)
}
