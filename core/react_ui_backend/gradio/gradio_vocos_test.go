package gradio

import (
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/react_ui_backend/jsjson"
)

func TestVocosNpzFileAddressBecomesALocalCacheFile(t *testing.T) {
	var seen any
	next := func(c *gradioCall, params any) (any, error) { seen = params; return nil, nil }
	wrapped := vocosNpzFile(next)

	// an extension page's file input holds the address
	if _, err := wrapped(nil, obj("npz_file", "file-input-cache/a.npz")); err != nil {
		t.Fatal(err)
	}
	f := seen.(*jsjson.Object).Get("npz_file").(*jsjson.Object)
	if f.Get("__type") != "local_cache_file" || f.Get("path") != "file-input-cache/a.npz" {
		t.Fatalf("npz_file: %v", f)
	}

	// the built-in page already sends a local_cache_file; an empty address is left for the engine to refuse
	in := obj("npz_file", obj("__type", "local_cache_file", "path", "x.npz"))
	wrapped(nil, in)
	if seen.(*jsjson.Object).Get("npz_file") != in.Get("npz_file") {
		t.Fatalf("built-in request changed")
	}
	wrapped(nil, obj("npz_file", ""))
	if seen.(*jsjson.Object).Get("npz_file") != "" {
		t.Fatalf("empty address changed")
	}
}

func TestVocosNpzFileReadsAGenerationNameFromTheApp(t *testing.T) {
	var seen any
	next := func(c *gradioCall, params any) (any, error) { seen = params; return nil, nil }
	wrapped := vocosNpzFile(next)
	c := &gradioCall{selfHost: "127.0.0.1:7999"}
	path := func(in string) any {
		if _, err := wrapped(c, obj("npz_file", in)); err != nil {
			t.Fatal(err)
		}
		return seen.(*jsjson.Object).Get("npz_file").(*jsjson.Object).Get("path")
	}
	if got := path("voices/a b.npz"); got != "http://127.0.0.1:7999/api/webui-generations/voices/a%20b.npz" {
		t.Fatalf("voice: %v", got)
	}
	if got := path("outputs/x/x.npz"); got != "http://127.0.0.1:7999/api/webui-generations/outputs/x/x.npz" {
		t.Fatalf("output: %v", got)
	}
	// the voice lists name files the way the OS does
	if got := path("voices" + string(rune(92)) + "Alice.npz"); got != "http://127.0.0.1:7999/api/webui-generations/voices/Alice.npz" {
		t.Fatalf("windows name: %v", got)
	}
	// not a generation name: left as it was (the Vocos page's uploads, a way out of the folder, a full address)
	for _, in := range []string{"file-input-cache/a.npz", "voices/../x.npz", "voices/a.npz?x=1", "http://elsewhere/voices/a.npz", "voices/..\\x.npz"} {
		if got := path(in); got != in {
			t.Errorf("%q became %v", in, got)
		}
	}
}
