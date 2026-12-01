package react_ui_backend

import "testing"

func TestVocosNpzFileAddressBecomesALocalCacheFile(t *testing.T) {
	var seen any
	next := func(c *gradioCall, params any) (any, error) { seen = params; return nil, nil }
	wrapped := vocosNpzFile(next)

	// an extension page's file input holds the address
	if _, err := wrapped(nil, obj("npz_file", "file-input-cache/a.npz")); err != nil {
		t.Fatal(err)
	}
	f := seen.(*gradioObject).get("npz_file").(*gradioObject)
	if f.get("__type") != "local_cache_file" || f.get("path") != "file-input-cache/a.npz" {
		t.Fatalf("npz_file: %v", f)
	}

	// the built-in page already sends a local_cache_file; an empty address is left for the engine to refuse
	in := obj("npz_file", obj("__type", "local_cache_file", "path", "x.npz"))
	wrapped(nil, in)
	if seen.(*gradioObject).get("npz_file") != in.get("npz_file") {
		t.Fatalf("built-in request changed")
	}
	wrapped(nil, obj("npz_file", ""))
	if seen.(*gradioObject).get("npz_file") != "" {
		t.Fatalf("empty address changed")
	}
}
