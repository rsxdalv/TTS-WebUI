package react_ui_backend

// How the browser gets the files a Gradio call returns. TTS_GO_FILE_MODE picks
// one (process environment or the react-ui env files, like GRADIO_BACKEND):
//
//	proxy   result URLs become /api/gradio-file-proxy/<path>; Go
//	        fetches the file from Gradio and sends it on.
//	router  result URLs become <backend path>/<path>, such as
//	        /gradio-legacy/gradio_api/file=... or /<pkg>/gradio_api/file=...: the
//	        browser asks the router, which already forwards that prefix to Gradio
//	        or the engine. Nothing in this package touches the bytes. Used only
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
	"fmt"
	"mime"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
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

// parseFileMode returns the mode for the setting's value; unset or empty is disk.
func parseFileMode(v string) (string, error) {
	switch m := strings.ToLower(strings.TrimSpace(v)); m {
	case "", FileModeDisk:
		return FileModeDisk, nil
	case FileModeProxy, FileModeRouter:
		return m, nil
	default:
		return "", fmt.Errorf("%s must be proxy, router or disk, got %q", EnvFileMode, v)
	}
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

// routerFilePrefix is the path prefix the router gives the backend ("/gradio-legacy",
// "/<pkg>"), or "" when router mode cannot be used: the backend is on another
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
