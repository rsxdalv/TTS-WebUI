package react_ui_backend

// Frames: the untrusted, one-file pages of lane D (documentation/core-rewrite/EXT-D-FRAMES.md), listed next to the
// add-on modules in <root>/extensions.frontend.json:
//
//	{"frames":[{"id":"my-ui","name":"My UI","dir":"extensions-ui/my-ui","entry":"index.html",
//	            "permissions":["toast","engine"],"engine":"tts_webui_extension.kokoro",
//	            "nav":{"label":"My UI","group":"Tools"}}]}
//
// GET /ext-ui/manifest.json lists them with "frames"; GET /ext-ui/frames/<id> answers the entry file as TEXT
// (text/plain, nosniff, CSP sandbox). The frontend fetches that text and puts it in a sandboxed frame as srcdoc, so
// the file is never a page of this origin: opened on its own, the browser shows source, never runs it. That is why
// the frame's HTML is not served from /ext-ui/files with a script type: a frame is not trusted code.

import (
	"encoding/json"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
)

// extFramePermissions are the permissions a frame may ask for (frontend/src/frame/protocol.ts PERMISSIONS).
var extFramePermissions = map[string]bool{"toast": true, "audio": true, "engine": true, "nav": true, "storage": true}

// extEnginePackage is an engine's route name: dotted, like tts_webui_extension.kokoro. A bare word could be a host path.
var extEnginePackage = regexp.MustCompile(`^[A-Za-z0-9_]+(\.[A-Za-z0-9_-]+)+$`)

// maxFrameHTML is the most HTML a frame may bring (the frontend refuses more as well).
const maxFrameHTML = 5 << 20

type extFrameNav struct {
	Label string `json:"label"`
	Group string `json:"group,omitempty"`
}

type extFrameEntry struct {
	ID          string       `json:"id"`
	Name        string       `json:"name"`
	Dir         string       `json:"dir"`
	Entry       string       `json:"entry"`
	Permissions []string     `json:"permissions"`
	Engine      string       `json:"engine"`
	Nav         *extFrameNav `json:"nav"`
}

type extManifestFrame struct {
	ID          string       `json:"id"`
	Name        string       `json:"name"`
	URL         string       `json:"url"`
	Permissions []string     `json:"permissions"`
	Engine      string       `json:"engine,omitempty"`
	Nav         *extFrameNav `json:"nav,omitempty"`
}

// validFrameEntry is validModuleFile for a page: a clean relative path to an .html file.
func validFrameEntry(p string) bool {
	if p == "" || strings.ContainsAny(p, "\\\x00") || strings.HasPrefix(p, "/") {
		return false
	}
	for _, seg := range strings.Split(p, "/") {
		if seg == "" || strings.HasPrefix(seg, ".") {
			return false
		}
	}
	ext := strings.ToLower(path.Ext(p))
	return ext == ".html" || ext == ".htm"
}

// readFrameEntries is the "frames" list of the file as written. It is read apart from the modules, so a line that
// does not parse for one does not hide the other.
func (m *extModules) readFrameEntries() []extFrameEntry {
	data, err := os.ReadFile(filepath.Join(m.root, ExtModulesFile))
	if err != nil {
		return nil
	}
	var f struct {
		Frames []extFrameEntry `json:"frames"`
	}
	if json.Unmarshal(data, &f) != nil {
		return nil
	}
	return f.Frames
}

// readFrames returns the usable frames: a valid id, a directory inside the root, a regular .html entry no larger than
// maxFrameHTML, only known permissions, and an engine package whenever (and only when) the engine permission is asked.
// A bad entry is left out, like a bad module.
func (m *extModules) readFrames(entries []extFrameEntry) []extFrameEntry {
	var out []extFrameEntry
	seen := map[string]bool{}
	for _, e := range entries {
		if !extModuleID.MatchString(e.ID) || seen[e.ID] || !validFrameEntry(e.Entry) {
			continue
		}
		dir, ok := m.resolveDir(e.Dir)
		if !ok {
			continue
		}
		if st, err := os.Stat(filepath.Join(dir, filepath.FromSlash(e.Entry))); err != nil || !st.Mode().IsRegular() || st.Size() > maxFrameHTML {
			continue
		}
		perms, ok := cleanFramePermissions(e.Permissions)
		if !ok {
			continue
		}
		wantsEngine := false
		for _, p := range perms {
			wantsEngine = wantsEngine || p == "engine"
		}
		if wantsEngine != (e.Engine != "") || (wantsEngine && !extEnginePackage.MatchString(e.Engine)) {
			continue
		}
		if e.Nav != nil && (strings.TrimSpace(e.Nav.Label) == "" || len(e.Nav.Label) > 120 || len(e.Nav.Group) > 120) {
			e.Nav = nil
		}
		e.Permissions = perms
		seen[e.ID] = true
		out = append(out, e)
	}
	return out
}

// cleanFramePermissions drops repeats and refuses an unknown name: a typo must not silently narrow or widen the grant.
func cleanFramePermissions(in []string) ([]string, bool) {
	out := []string{}
	have := map[string]bool{}
	for _, p := range in {
		if !extFramePermissions[p] {
			return nil, false
		}
		if !have[p] {
			have[p] = true
			out = append(out, p)
		}
	}
	return out, true
}

func (m *extModules) manifestFrames(entries []extFrameEntry) []extManifestFrame {
	out := []extManifestFrame{}
	for _, e := range m.readFrames(entries) {
		dir, _ := m.resolveDir(e.Dir)
		name := strings.TrimSpace(e.Name)
		if name == "" || len(name) > 120 {
			name = e.ID
		}
		u := "/ext-ui/frames/" + e.ID
		if st, err := os.Stat(filepath.Join(dir, filepath.FromSlash(e.Entry))); err == nil {
			u += "?v=" + strconv.FormatInt(st.ModTime().UnixNano(), 36)
		}
		out = append(out, extManifestFrame{ID: e.ID, Name: name, URL: u, Permissions: e.Permissions, Engine: e.Engine, Nav: e.Nav})
	}
	return out
}

// serveFrame answers one frame's HTML as text.
func (m *extModules) serveFrame(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !extModuleID.MatchString(id) {
		http.NotFound(w, r)
		return
	}
	for _, e := range m.readFrames(m.readFrameEntries()) {
		if e.ID != id {
			continue
		}
		dir, ok := m.resolveDir(e.Dir)
		if !ok {
			break
		}
		real, err := filepath.EvalSymlinks(filepath.Join(dir, filepath.FromSlash(e.Entry)))
		if err != nil {
			break
		}
		// A symlink inside the frame's folder must not lead out of it.
		if rel, err := filepath.Rel(dir, real); err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
			break
		}
		f, err := os.Open(real)
		if err != nil {
			break
		}
		defer f.Close()
		st, err := f.Stat()
		if err != nil || !st.Mode().IsRegular() || st.Size() > maxFrameHTML {
			break
		}
		h := w.Header()
		// Text, never a document: the frontend passes it to a sandboxed frame; opened directly it shows source.
		h.Set("Content-Type", "text/plain; charset=utf-8")
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Content-Security-Policy", "sandbox")
		h.Set("Cache-Control", "no-cache")
		http.ServeContent(w, r, "", st.ModTime(), f)
		return
	}
	http.NotFound(w, r)
}
