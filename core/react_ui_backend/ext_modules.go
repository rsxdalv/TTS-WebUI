package react_ui_backend

// Serving the add-on modules of the React UI (lane C of the extension design,
// documentation/core-rewrite/EXTENSION-MODULES.md): ES modules built against
// one build of the frontend, listed in <root>/extensions.frontend.json:
//
//	{"modules":[{"id":"hello","name":"Hello","dir":"extensions-ui/hello",
//	             "entry":"index.js","css":["style.css"],"host_api":1,"build":"ab12cd3"}]}
//
// GET /ext-ui/manifest.json answers the list with each file's URL. GET
// /ext-ui/files/<id>/<path> serves a file under that module's directory.
//
// A module is trusted code: the page runs it with the app's privileges. That is
// why these routes belong on the normal port only; the control port must never
// serve them (SECURITY-NOTES.md: extension scripts never run on the control
// origin). Whoever mounts the control layout leaves this claim out.

import (
	"encoding/json"
	"mime"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
)

func init() {
	RegisterClaim(Claim{
		Switch:   "ext-ui",
		Patterns: []string{"GET /ext-ui/manifest.json", "GET /ext-ui/files/{id}/{path...}", "GET /ext-ui/frames/{id}"},
		// Not on the control port, unless Settings says so (ext_modules_guard.go). A frame's HTML is only text, but it is
		// part of the same claim and follows the same rule.
		NormalOnly: []string{"GET /ext-ui/manifest.json", "GET /ext-ui/files/{id}/{path...}", "GET /ext-ui/frames/{id}"},
		Handler:    func(d Deps) http.Handler { return newExtModules(d.Root) },
	})
}

// ExtModulesFile is the list of the add-on modules, in the install root.
const ExtModulesFile = "extensions.frontend.json"

var extModuleID = regexp.MustCompile(`^[a-z0-9][a-z0-9._-]{0,63}$`)

// extModuleFileTypes are the kinds of file a module may be served: its code,
// styles, source maps, data and the assets they reference.
var extModuleFileTypes = map[string]string{
	".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
	".css": "text/css; charset=utf-8", ".map": "application/json", ".json": "application/json",
	".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
	".webp": "image/webp", ".gif": "image/gif", ".ico": "image/x-icon",
	".woff": "font/woff", ".woff2": "font/woff2", ".wasm": "application/wasm",
}

type extModuleEntry struct {
	ID      string   `json:"id"`
	Name    string   `json:"name"`
	Dir     string   `json:"dir"`
	Entry   string   `json:"entry"`
	CSS     []string `json:"css"`
	HostAPI int      `json:"host_api"`
	Build   string   `json:"build"`
}

type extModulesFile struct {
	Modules []extModuleEntry `json:"modules"`
}

type extManifestModule struct {
	ID      string   `json:"id"`
	Name    string   `json:"name,omitempty"`
	URL     string   `json:"url"`
	CSS     []string `json:"css,omitempty"`
	HostAPI int      `json:"hostApi"`
	Build   string   `json:"build,omitempty"`
}

type extModules struct{ root string }

func newExtModules(root string) http.Handler { return &extModules{root: root} }

// read returns the usable entries of the list: a valid id, a directory inside the
// root that exists, and an entry file of an allowed type. A bad entry is left out;
// one broken line must not hide the others. A missing or unreadable file is an
// empty list.
func (m *extModules) read() []extModuleEntry {
	data, err := os.ReadFile(filepath.Join(m.root, ExtModulesFile))
	if err != nil {
		return nil
	}
	var f extModulesFile
	if json.Unmarshal(data, &f) != nil {
		return nil
	}
	var out []extModuleEntry
	seen := map[string]bool{}
	for _, e := range f.Modules {
		if !extModuleID.MatchString(e.ID) || seen[e.ID] {
			continue
		}
		dir, ok := m.resolveDir(e.Dir)
		if !ok || !validModuleFile(e.Entry) {
			continue
		}
		if st, err := os.Stat(filepath.Join(dir, filepath.FromSlash(e.Entry))); err != nil || !st.Mode().IsRegular() {
			continue
		}
		seen[e.ID] = true
		out = append(out, e)
	}
	return out
}

// resolveDir turns the entry's dir (relative to the install root) into an
// absolute directory that lies inside the root. A path that climbs out of the
// root is refused, and so is one whose real location (symlinks) is outside it.
func (m *extModules) resolveDir(rel string) (string, bool) {
	if rel == "" || filepath.IsAbs(rel) || strings.ContainsRune(rel, 0) {
		return "", false
	}
	clean := filepath.Clean(filepath.FromSlash(rel))
	if clean == "." || clean == ".." || strings.HasPrefix(clean, ".."+string(filepath.Separator)) {
		return "", false
	}
	abs := filepath.Join(m.root, clean)
	realRoot, err := filepath.EvalSymlinks(m.root)
	if err != nil {
		return "", false
	}
	realDir, err := filepath.EvalSymlinks(abs)
	if err != nil {
		return "", false
	}
	if r, err := filepath.Rel(realRoot, realDir); err != nil || r == ".." || strings.HasPrefix(r, ".."+string(filepath.Separator)) {
		return "", false
	}
	if st, err := os.Stat(realDir); err != nil || !st.IsDir() {
		return "", false
	}
	return realDir, true
}

// validModuleFile reports whether p is a clean relative path of an allowed type:
// no dot segments, no backslash, no hidden file.
func validModuleFile(p string) bool {
	if p == "" || strings.ContainsAny(p, "\\\x00") || strings.HasPrefix(p, "/") {
		return false
	}
	for _, seg := range strings.Split(p, "/") {
		if seg == "" || strings.HasPrefix(seg, ".") {
			return false
		}
	}
	_, ok := extModuleFileTypes[strings.ToLower(path.Ext(p))]
	return ok
}

func (m *extModules) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	switch {
	case r.URL.Path == "/ext-ui/manifest.json":
		m.serveManifest(w)
	case strings.HasPrefix(r.URL.Path, "/ext-ui/files/"):
		m.serveFile(w, r)
	case strings.HasPrefix(r.URL.Path, "/ext-ui/frames/"):
		m.serveFrame(w, r)
	default:
		http.NotFound(w, r)
	}
}

func (m *extModules) serveManifest(w http.ResponseWriter) {
	out := struct {
		Modules []extManifestModule `json:"modules"`
		// Frames are lane D's untrusted pages (ext_frames.go).
		Frames []extManifestFrame `json:"frames"`
	}{Modules: []extManifestModule{}, Frames: m.manifestFrames(m.readFrameEntries())}
	for _, e := range m.read() {
		dir, _ := m.resolveDir(e.Dir)
		mod := extManifestModule{ID: e.ID, Name: e.Name, HostAPI: e.HostAPI, Build: e.Build}
		mod.URL = m.fileURL(e.ID, dir, e.Entry)
		for _, c := range e.CSS {
			if validModuleFile(c) && strings.EqualFold(path.Ext(c), ".css") {
				mod.CSS = append(mod.CSS, m.fileURL(e.ID, dir, c))
			}
		}
		out.Modules = append(out.Modules, mod)
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	_ = json.NewEncoder(w).Encode(out)
}

// fileURL is the URL of a module's file. The query is the file's modification
// time, so a rebuilt module is a new URL for the browser's module cache.
func (m *extModules) fileURL(id, dir, rel string) string {
	u := "/ext-ui/files/" + id + "/" + rel
	if st, err := os.Stat(filepath.Join(dir, filepath.FromSlash(rel))); err == nil {
		u += "?v=" + strconv.FormatInt(st.ModTime().UnixNano(), 36)
	}
	return u
}

func (m *extModules) serveFile(w http.ResponseWriter, r *http.Request) {
	id, rel := r.PathValue("id"), r.PathValue("path")
	if !extModuleID.MatchString(id) || !validModuleFile(rel) {
		http.NotFound(w, r)
		return
	}
	for _, e := range m.read() {
		if e.ID != id {
			continue
		}
		dir, ok := m.resolveDir(e.Dir)
		if !ok {
			break
		}
		file := filepath.Join(dir, filepath.FromSlash(rel))
		// A symlink inside the module's folder must not lead out of it.
		real, err := filepath.EvalSymlinks(file)
		if err != nil {
			break
		}
		if r2, err := filepath.Rel(dir, real); err != nil || r2 == ".." || strings.HasPrefix(r2, ".."+string(filepath.Separator)) {
			break
		}
		f, err := os.Open(real)
		if err != nil {
			break
		}
		defer f.Close()
		st, err := f.Stat()
		if err != nil || !st.Mode().IsRegular() {
			break
		}
		ct := extModuleFileTypes[strings.ToLower(path.Ext(rel))]
		if ct == "" {
			ct = mime.TypeByExtension(path.Ext(rel))
		}
		w.Header().Set("Content-Type", ct)
		w.Header().Set("X-Content-Type-Options", "nosniff")
		// A module is rebuilt in place while it is being written, so the browser asks again each time.
		w.Header().Set("Cache-Control", "no-cache")
		http.ServeContent(w, r, "", st.ModTime(), f)
		return
	}
	http.NotFound(w, r)
}
