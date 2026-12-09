package onnx

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

func writeFiles(t *testing.T, names ...string) string {
	t.Helper()
	dir := t.TempDir()
	for _, n := range names {
		if err := os.WriteFile(filepath.Join(dir, n), []byte("x"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return dir
}

// The catalog names the kind takes: all 12 moonshine assets, both layouts.
func TestMoonshineMatchesTheCatalog(t *testing.T) {
	k := registry["moonshine"]
	var got []string
	for _, e := range snapshotEntries(t) {
		if e.Release == "asr-models" && k.Match(e) {
			got = append(got, e.Name)
			if k.Refuse != nil && k.Refuse(e) != "" {
				t.Errorf("%s is refused: %s", e.Name, k.Refuse(e))
			}
		}
	}
	t.Logf("moonshine takes %d: %v", len(got), got)
	if len(got) != 12 {
		t.Errorf("moonshine takes %d assets, want 12", len(got))
	}
	for _, n := range got {
		if !strings.Contains(n, "moonshine") {
			t.Errorf("%s is not moonshine", n)
		}
	}
}

func TestMoonshineLayouts(t *testing.T) {
	k := registry["moonshine"]
	v1 := writeFiles(t, "preprocess.onnx", "encode.int8.onnx", "uncached_decode.int8.onnx", "cached_decode.int8.onnx", "tokens.txt", "LICENSE")
	l, err := k.Discover(v1)
	if err != nil {
		t.Fatal(err)
	}
	args := k.Args(v1, l)
	for _, want := range []string{"--moonshine-preprocessor=", "--moonshine-encoder=", "--moonshine-uncached-decoder=", "--moonshine-cached-decoder=", "--tokens="} {
		if !slices.ContainsFunc(args, func(a string) bool { return strings.HasPrefix(a, want) }) {
			t.Errorf("v1 args lack %s: %v", want, args)
		}
	}
	if slices.ContainsFunc(args, func(a string) bool { return strings.HasPrefix(a, "--moonshine-merged-decoder") }) {
		t.Errorf("v1 args name a merged decoder: %v", args)
	}

	v2 := writeFiles(t, "encoder_model.ort", "decoder_model_merged.ort", "tokens.txt", "LICENSE")
	l, err = k.Discover(v2)
	if err != nil {
		t.Fatal(err)
	}
	args = k.Args(v2, l)
	if len(args) != 3 || !strings.HasPrefix(args[1], "--moonshine-encoder=") || !strings.HasPrefix(args[2], "--moonshine-merged-decoder=") {
		t.Errorf("v2 args: %v", args)
	}

	if _, err := k.Discover(writeFiles(t, "tokens.txt", "encoder_model.ort")); err == nil {
		t.Error("an archive without a decoder was accepted")
	}
}
