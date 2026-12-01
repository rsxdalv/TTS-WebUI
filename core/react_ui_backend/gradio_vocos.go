package react_ui_backend

import (
	"net/url"
	"strings"
)

// vocosNpzFile makes an NPZ route take the file the way an extension page holds it. The built-in page sends the input as a
// local_cache_file ({__type, path}); an extension page's file input (with accept) holds the file's address, a string. The
// address becomes the local_cache_file the route already resolves, so both pages are answered the same.
//
// A name in one of the generation folders ("voices/a.npz", "outputs/<folder>/<folder>.npz": what Bark's voice menus and its
// Voices list hold) is read from the app's own /api/webui-generations/, the way the built-in Bark page sends it as a full address.
func vocosNpzFile(next endpointFn) endpointFn {
	return func(c *gradioCall, params any) (any, error) {
		if view, err := objectView(params); err == nil {
			if path, ok := view.get("npz_file").(string); ok && path != "" {
				// the voice lists name files the way the OS does (voices\Alice.npz on Windows)
				if name := strings.ReplaceAll(path, "\\", "/"); c != nil && c.selfHost != "" && isGenerationName(name) {
					path = (&url.URL{Scheme: "http", Host: c.selfHost, Path: "/api/webui-generations/" + name}).String()
				}
				v := view.clone()
				v.set("npz_file", obj("__type", "local_cache_file", "path", path))
				params = v
			}
		}
		return next(c, params)
	}
}

// generationFolders are the folders the app serves under /api/webui-generations/.
var generationFolders = []string{"voices/", "outputs/", "favorites/", "collections/"}

// isGenerationName: a relative name that starts in one of the generation folders and has no way out of it.
func isGenerationName(name string) bool {
	if strings.Contains(name, "..") || strings.Contains(name, "?") || strings.Contains(name, "#") {
		return false
	}
	for _, f := range generationFolders {
		if strings.HasPrefix(name, f) {
			return true
		}
	}
	return false
}
