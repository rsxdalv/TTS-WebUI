package react_ui_backend

// vocosNpzFile makes an NPZ route take the file the way an extension page holds it. The built-in page sends the input as a
// local_cache_file ({__type, path}); an extension page's file input (with accept) holds the file's address, a string. The
// address becomes the local_cache_file the route already resolves, so both pages are answered the same.
func vocosNpzFile(next endpointFn) endpointFn {
	return func(c *gradioCall, params any) (any, error) {
		if view, err := objectView(params); err == nil {
			if path, ok := view.get("npz_file").(string); ok && path != "" {
				v := view.clone()
				v.set("npz_file", obj("__type", "local_cache_file", "path", path))
				params = v
			}
		}
		return next(c, params)
	}
}
