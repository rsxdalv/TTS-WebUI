package onnx

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// The pocket kind takes the two Pocket TTS assets and nothing else.
func TestPocketMatchesTheCatalog(t *testing.T) {
	k := registry["pocket"]
	var got []string
	var entries []modelcatalog.Entry
	for _, e := range snapshotEntries(t) {
		if e.Release == "tts-models" && k.Match(e) {
			got = append(got, e.Name)
			entries = append(entries, e)
		}
	}
	t.Logf("pocket matches %d: %v", len(got), got)
	if len(got) != 2 {
		t.Fatalf("want the 2 pocket-tts assets, got %v", got)
	}
	for _, e := range entries {
		if !strings.Contains(e.Name, "pocket-tts") {
			t.Errorf("%s is not a pocket asset", e.Name)
		}
		if !NeedForEntry(e).Runnable {
			t.Errorf("%s should be runnable", e.Name)
		}
	}
}

// Both builds are found: the int8 one has *.int8.onnx for the three large models.
func TestPocketDiscoversBothBuilds(t *testing.T) {
	for name, files := range map[string][]string{
		"int8":  {"lm_flow.int8.onnx", "lm_main.int8.onnx", "encoder.onnx", "decoder.int8.onnx", "text_conditioner.onnx"},
		"plain": {"lm_flow.onnx", "lm_main.onnx", "encoder.onnx", "decoder.onnx", "text_conditioner.onnx"},
	} {
		t.Run(name, func(t *testing.T) {
			dir := t.TempDir()
			for _, f := range append(files, "vocab.json", "token_scores.json") {
				if err := os.WriteFile(filepath.Join(dir, f), nil, 0o644); err != nil {
					t.Fatal(err)
				}
			}
			k := registry["pocket"]
			l, err := k.Discover(dir)
			if err != nil {
				t.Fatal(err)
			}
			args := strings.Join(k.Args(dir, l), " ")
			for _, f := range files {
				if !strings.Contains(args, f) {
					t.Errorf("args lack %s: %s", f, args)
				}
			}
			os.Remove(filepath.Join(dir, "vocab.json"))
			if _, err := k.Discover(dir); err == nil {
				t.Error("a model without vocab.json must not load")
			}
		})
	}
}
