package react_ui_backend

// Folder browser for the Settings folder picker (Model location): lists the
// sub-folders of a folder on this computer, so a path can be picked instead of
// typed. A browser cannot tell where on disk a folder is, so the server does.
//
// Read-only, folders only (no file names, sizes or contents), and answered only
// to a client on this computer: with LAN mode on, other devices must not be able
// to walk the disk (documentation/core-rewrite/SECURITY-NOTES.md, rule 4). Behind
// a port mapping (Docker) the client is not loopback either, so the picker is
// off there and the text field remains.

import (
	"encoding/json"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
)

func init() {
	RegisterClaim(Claim{
		Switch:    "go-folders",
		Patterns:  []string{"GET /api/go-data/folders"},
		LocalOnly: []string{"GET /api/go-data/folders"},
		Handler:   func(Deps) http.Handler { return newFolders(listFolderRoots) },
	})
}

// maxFolders caps one answer; a folder with more sub-folders says so.
const maxFolders = 1000

type folderEntry struct {
	Name string `json:"name"`
	Path string `json:"path"`
}

type foldersAnswer struct {
	// Path is the folder listed, absolute and cleaned.
	Path string `json:"path"`
	// Parent is the folder above, or "" at a root.
	Parent string `json:"parent"`
	// Roots are the drives (Windows) or "/" to start from.
	Roots []folderEntry `json:"roots"`
	// Home is the user's home folder, "" if unknown.
	Home string `json:"home"`
	// Dirs are the sub-folders, by name without regard to case.
	Dirs      []folderEntry `json:"dirs"`
	Truncated bool          `json:"truncated"`
	// Fallback is true when nearest=1 was asked and Requested did not exist (or was a
	// file): Path is then the closest folder above it that does.
	Fallback  bool   `json:"fallback"`
	Requested string `json:"requested,omitempty"`
}

// listFolderRoots is the drives that exist on Windows, "/" elsewhere.
func listFolderRoots() []folderEntry {
	if runtime.GOOS != "windows" {
		return []folderEntry{{Name: "/", Path: "/"}}
	}
	var out []folderEntry
	for c := 'A'; c <= 'Z'; c++ {
		root := string(c) + `:\`
		if st, err := os.Stat(root); err == nil && st.IsDir() {
			out = append(out, folderEntry{Name: string(c) + ":", Path: root})
		}
	}
	return out
}

func isLoopbackClient(r *http.Request) bool {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return false
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsLoopback()
}

// cleanFolderPath accepts only an absolute path ("D:" means the drive's root on
// Windows) and returns it cleaned.
func cleanFolderPath(p string) (string, bool) {
	p = strings.TrimSpace(p)
	if p == "" || len(p) > 4096 || strings.ContainsRune(p, 0) {
		return "", false
	}
	if runtime.GOOS == "windows" && len(p) == 2 && p[1] == ':' {
		p += `\`
	}
	if !filepath.IsAbs(p) {
		return "", false
	}
	return filepath.Clean(p), true
}

// expandHome turns a leading "~" into the home folder, so a field can start from
// "~/.cache/torch" on any system.
func expandHome(p, home string) string {
	p = strings.TrimSpace(p)
	switch {
	case home == "":
		return p
	case p == "~":
		return home
	case strings.HasPrefix(p, "~/") || strings.HasPrefix(p, `~\`):
		return filepath.Join(home, p[2:])
	}
	return p
}

func folderError(w http.ResponseWriter, status int, msg string) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": msg})
}

// newFolders answers GET ?path=<absolute folder>[&hidden=1][&nearest=1]. No path
// starts at the home folder (or the first root); "~" stands for the home folder;
// nearest=1 opens the closest existing folder above a path that is not there.
func newFolders(roots func() []folderEntry) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !isLoopbackClient(r) {
			folderError(w, http.StatusForbidden, "Folder browsing is only offered on this computer. Type the path instead.")
			return
		}
		home, _ := os.UserHomeDir()
		rs := roots()
		path := r.URL.Query().Get("path")
		if strings.TrimSpace(path) == "" {
			path = home
			if path == "" && len(rs) > 0 {
				path = rs[0].Path
			}
		}
		dir, ok := cleanFolderPath(expandHome(path, home))
		if !ok {
			folderError(w, http.StatusBadRequest, "Enter a full folder path, such as D:\\models or /data/models.")
			return
		}
		requested, fallback := dir, false
		if r.URL.Query().Get("nearest") == "1" {
			for {
				if s, err := os.Stat(dir); err == nil && s.IsDir() {
					break
				}
				parent := filepath.Dir(dir)
				if parent == dir {
					break
				}
				dir, fallback = parent, true
			}
		}
		st, err := os.Stat(dir)
		switch {
		case os.IsNotExist(err):
			folderError(w, http.StatusNotFound, "That folder does not exist.")
			return
		case os.IsPermission(err):
			folderError(w, http.StatusForbidden, "That folder cannot be opened.")
			return
		case err != nil:
			folderError(w, http.StatusBadRequest, "That path cannot be used.")
			return
		case !st.IsDir():
			folderError(w, http.StatusBadRequest, "That is not a folder.")
			return
		}
		entries, err := os.ReadDir(dir)
		if err != nil {
			if os.IsPermission(err) {
				folderError(w, http.StatusForbidden, "That folder cannot be opened.")
				return
			}
			folderError(w, http.StatusBadRequest, "That folder cannot be read.")
			return
		}
		showHidden := r.URL.Query().Get("hidden") == "1"
		dirs := make([]folderEntry, 0, len(entries))
		for _, e := range entries {
			name := e.Name()
			if !showHidden && strings.HasPrefix(name, ".") {
				continue
			}
			full := filepath.Join(dir, name)
			isDir := e.IsDir()
			if !isDir && e.Type()&os.ModeSymlink != 0 {
				if s, err := os.Stat(full); err == nil && s.IsDir() {
					isDir = true
				}
			}
			if isDir {
				dirs = append(dirs, folderEntry{Name: name, Path: full})
			}
		}
		slices.SortFunc(dirs, func(a, b folderEntry) int {
			return strings.Compare(strings.ToLower(a.Name), strings.ToLower(b.Name))
		})
		answer := foldersAnswer{Path: dir, Roots: rs, Home: home}
		if fallback {
			answer.Fallback, answer.Requested = true, requested
		}
		if len(dirs) > maxFolders {
			dirs, answer.Truncated = dirs[:maxFolders], true
		}
		answer.Dirs = dirs
		if parent := filepath.Dir(dir); parent != dir {
			answer.Parent = parent
		}
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		_ = json.NewEncoder(w).Encode(answer)
	})
}
