package gradio

// How the browser gets the files a Gradio call returns. Settings > Generated files
// picks one (config.json["proxy"]["file_mode"], applied at once); TTS_GO_FILE_MODE,
// in the process environment or the react-ui env files, overrides it:
//
//	proxy   result URLs become /api/gradio-file-proxy/<path>; Go
//	        fetches the file from Gradio and sends it on.
//	router  result URLs become <backend path>/<path>, such as
//	        /<pkg>/gradio_api/file=...: the browser asks the router, which
//	        already forwards that prefix to the engine. Nothing in this package touches the bytes. Used only
//	        when the backend sits under a path prefix on this app's own port
//	        (loopback host); otherwise the URL stays a proxy URL.
//	disk    (default) result URLs stay proxy URLs, but the proxy route reads the
//	        file from disk when the path Gradio named is under a known folder (Gradio's
//	        temp folder and the install's outputs), and falls back to fetching
//	        it from Gradio when it is not. Needs Gradio on this machine.
//
// The other two stay for when disk misbehaves: TTS_GO_FILE_MODE=proxy is the
// old behaviour. Every file response from the proxy route carries X-File-Source: disk or proxy.

import (
	"encoding/json"
	"fmt"
	"mime"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

// EnvFileMode is the name of the setting.
const EnvFileMode = "TTS_GO_FILE_MODE"

// The values of EnvFileMode.
const (
	FileModeProxy  = "proxy"
	FileModeRouter = "router"
	FileModeDisk   = "disk"
)

// ParseFileMode returns the mode for the setting's value; unset or empty is disk.
func ParseFileMode(v string) (string, error) {
	switch m := strings.ToLower(strings.TrimSpace(v)); m {
	case "", FileModeDisk:
		return FileModeDisk, nil
	case FileModeProxy, FileModeRouter:
		return m, nil
	default:
		return "", fmt.Errorf("%s must be proxy, router or disk, got %q", EnvFileMode, v)
	}
}

// FileModeSetting is the mode in force. TTS_GO_FILE_MODE, when it is set,
// wins and locks the setting (like TTS_GO_PROXY_LISTEN). Otherwise it is
// config.json["proxy"]["file_mode"], which Settings > Generated files writes and
// which is read again whenever the file changes, so a change applies at once.
// Anything else is the default, disk. A nil setting is proxy (what tests that
// build their own Deps get).
type FileModeSetting struct {
	root string
	env  string // the validated TTS_GO_FILE_MODE, "" when unset

	mu     sync.Mutex
	stamp  time.Time
	size   int64
	stored string // config.json value, "" when absent or not valid
}

func NewFileModeSetting(root string, lookup func(string) string) (*FileModeSetting, error) {
	s := &FileModeSetting{root: root}
	if v := strings.TrimSpace(lookup(EnvFileMode)); v != "" {
		m, err := ParseFileMode(v)
		if err != nil {
			return nil, err
		}
		s.env = m
	}
	return s, nil
}

// EnvLocked reports whether the environment decides, so the stored value has no effect.
func (s *FileModeSetting) EnvLocked() bool { return s != nil && s.env != "" }

// Stored is the value in config.json ("" when none, or one that is not valid).
func (s *FileModeSetting) Stored() string {
	if s == nil {
		return ""
	}
	path := filepath.Join(s.root, "config.json")
	st, err := os.Stat(path)
	s.mu.Lock()
	defer s.mu.Unlock()
	if err != nil {
		s.stored, s.stamp, s.size = "", time.Time{}, 0
		return ""
	}
	if st.ModTime().Equal(s.stamp) && st.Size() == s.size {
		return s.stored
	}
	s.stamp, s.size, s.stored = st.ModTime(), st.Size(), ""
	b, err := os.ReadFile(path)
	if err != nil {
		return ""
	}
	var doc struct {
		Proxy struct {
			FileMode string `json:"file_mode"`
		} `json:"proxy"`
	}
	if json.Unmarshal(b, &doc) == nil {
		if m, err := ParseFileMode(doc.Proxy.FileMode); err == nil && strings.TrimSpace(doc.Proxy.FileMode) != "" {
			s.stored = m
		}
	}
	return s.stored
}

// Mode is the mode in force now.
func (s *FileModeSetting) Mode() string {
	switch {
	case s == nil:
		return FileModeProxy
	case s.env != "":
		return s.env
	case s.Stored() != "":
		return s.Stored()
	}
	return FileModeDisk
}

// isLoopbackBackend reports whether the backend URL points at this machine.
func isLoopbackBackend(backend string) bool {
	u, err := url.Parse(backend)
	if err != nil {
		return false
	}
	switch u.Hostname() {
	case "127.0.0.1", "localhost", "::1":
		return true
	}
	return false
}

// gradioPrefix is the path of the Gradio backend URL without its slashes:
// "http://127.0.0.1:7770/<pkg>/" gives "/<pkg>", the root gives "".
func gradioPrefix(backend string) string {
	u, err := url.Parse(strings.TrimSpace(backend))
	if err != nil {
		return ""
	}
	p := strings.TrimRight(u.Path, "/")
	if p == "" || !strings.HasPrefix(p, "/") {
		return ""
	}
	return p
}

// routerFilePrefix is the path prefix the router gives the backend ("/<pkg>"), or "" when router mode cannot be used: the backend is on another
// machine, or it is at the root of its own port, where a relative URL would
// reach the React UI instead of Gradio.
func routerFilePrefix(backend string) string {
	if !isLoopbackBackend(backend) {
		return ""
	}
	return gradioPrefix(backend)
}

// fileURLPrefix is what replaces the backend address at the start of a file URL.
func fileURLPrefix(mode, backend, engine string) string {
	if mode == FileModeRouter {
		if p := routerFilePrefix(backend); p != "" {
			return p + "/"
		}
	}
	prefix := "/api/gradio-file-proxy/"
	if engine != "" {
		prefix += engineFilePrefix + engine + "/"
	}
	return prefix
}

// diskRoots are the folders disk mode may read from: Gradio's temp folder
// (GRADIO_TEMP_DIR, <temp>/gradio and <root>/temp/gradio) and the install's output folders.
// Missing folders are skipped; the paths are resolved so a symlink cannot lead out.
func diskRoots(root string, lookup func(string) string) []string {
	cands := []string{
		filepath.Join(os.TempDir(), "gradio"),
		filepath.Join(root, "temp", "gradio"), // where the app's Gradio and the engines keep their files
		filepath.Join(root, "outputs"),
		filepath.Join(root, "outputs-rvc"),
	}
	if v := lookup("GRADIO_TEMP_DIR"); v != "" {
		cands = append(cands, v)
	}
	var out []string
	for _, c := range cands {
		if r, err := filepath.EvalSymlinks(c); err == nil {
			out = append(out, r)
		}
	}
	return out
}

// gradioFilePath is the file path in a Gradio file URL tail
// ("gradio_api/file=<path>" or "file=<path>"), or "" for any other tail.
func gradioFilePath(tail string) string {
	for _, p := range []string{"gradio_api/file=", "file="} {
		if rest, ok := strings.CutPrefix(tail, p); ok {
			return rest
		}
	}
	return ""
}

// serveFromDisk answers with the file named by tail when it lies under one of
// roots. It reports false, having written nothing, when it cannot (not a file
// URL, not allowed, missing), so the caller can fall back to the proxy.
func serveFromDisk(w http.ResponseWriter, r *http.Request, tail string, roots []string) bool {
	p := gradioFilePath(tail)
	if p == "" || !filepath.IsAbs(p) {
		return false
	}
	real, err := filepath.EvalSymlinks(filepath.Clean(p))
	if err != nil || !underAny(real, roots) {
		return false
	}
	f, err := os.Open(real)
	if err != nil {
		return false
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil || !st.Mode().IsRegular() {
		return false
	}
	h := w.Header()
	// Same rules as the proxy: only types the UI renders keep their type, the
	// rest downloads; the response comes from the UI's own origin.
	h.Set("Content-Type", proxyContentType(diskContentType(real)))
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Content-Security-Policy", "sandbox")
	h.Set("X-File-Source", "disk")
	// ServeContent adds Content-Length, Last-Modified and Range support.
	http.ServeContent(w, r, "", st.ModTime().Truncate(time.Second), f)
	return true
}

func underAny(path string, roots []string) bool {
	for _, root := range roots {
		rel, err := filepath.Rel(root, path)
		if err == nil && rel != "." && rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
			return true
		}
	}
	return false
}

// diskContentType is the type for a file name, with the common audio types
// fixed so it does not depend on the OS's registry.
func diskContentType(path string) string {
	switch strings.ToLower(filepath.Ext(path)) {
	case ".wav":
		return "audio/wav"
	case ".mp3":
		return "audio/mpeg"
	case ".flac":
		return "audio/flac"
	case ".ogg", ".opus":
		return "audio/ogg"
	case ".m4a":
		return "audio/mp4"
	case ".webm":
		return "audio/webm"
	}
	if t := mime.TypeByExtension(filepath.Ext(path)); t != "" {
		return t
	}
	return ""
}

// EffectiveFor is the mode in force when config.json holds stored ("" for none):
// the environment first, then stored, then the default.
func (s *FileModeSetting) EffectiveFor(stored string) string {
	switch {
	case s == nil:
		return FileModeProxy
	case s.env != "":
		return s.env
	case stored != "":
		return stored
	}
	return FileModeDisk
}
