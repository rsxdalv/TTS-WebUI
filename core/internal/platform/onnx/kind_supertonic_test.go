package onnx

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// The committed lists hold two Supertonic assets, one per kind.
func TestSupertonicMatchesTheCatalog(t *testing.T) {
	got := map[string][]string{}
	for _, e := range snapshotEntries(t) {
		k, ok := kindFor(e)
		if strings.Contains(e.Name, "supertonic") && (!ok || !strings.HasPrefix(k.Name, "supertonic")) {
			t.Errorf("%s is not taken by a supertonic kind", e.Name)
		}
		if ok && strings.HasPrefix(k.Name, "supertonic") {
			got[k.Name] = append(got[k.Name], e.Name)
			if !NeedForEntry(e).Runnable {
				t.Errorf("%s is not runnable", e.Name)
			}
		}
	}
	t.Logf("matched: %v", got)
	want := map[string]string{
		"supertonic":   "sherpa-onnx-supertonic-tts-int8-2026-03-06.tar.bz2",
		"supertonic-3": "sherpa-onnx-supertonic-3-tts-int8-2026-05-11.tar.bz2",
	}
	for kind, asset := range want {
		if !slices.Equal(got[kind], []string{asset}) {
			t.Errorf("%s matched %v, want [%s]", kind, got[kind], asset)
		}
	}
	if k, ok := kindFor(modelcatalog.NewEntry("asr-models", "sherpa-onnx-supertonic-tts-int8-2026-03-06.tar.bz2")); ok {
		t.Errorf("a supertonic name in another release went to %s", k.Name)
	}
}

func TestSupertonicLayoutAndArgs(t *testing.T) {
	dir := t.TempDir()
	for _, f := range []string{"duration_predictor.int8.onnx", "text_encoder.int8.onnx", "vector_estimator.int8.onnx", "vocoder.int8.onnx", "tts.json", "unicode_indexer.bin", "voice.bin"} {
		if err := os.WriteFile(filepath.Join(dir, f), []byte("x"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	k := registry["supertonic"]
	l, err := k.Discover(dir)
	if err != nil {
		t.Fatal(err)
	}
	args := strings.Join(k.Args(dir, l), " ")
	for _, want := range []string{"--supertonic-duration-predictor=" + filepath.Join(dir, "duration_predictor.int8.onnx"), "--supertonic-vocoder=" + filepath.Join(dir, "vocoder.int8.onnx"),
		"--supertonic-tts-json=" + filepath.Join(dir, "tts.json"), "--supertonic-unicode-indexer=" + filepath.Join(dir, "unicode_indexer.bin"), "--supertonic-voice-style=" + filepath.Join(dir, "voice.bin")} {
		if !strings.Contains(args, want) {
			t.Errorf("args lack %s: %s", want, args)
		}
	}
	run := strings.Join(k.RunArgs(l, RunInput{Voice: 3, Speed: 1.5, Language: "fr", Text: "Bonjour", OutDir: "/o"}), " ")
	for _, want := range []string{"--sid=3", "--speed=1.5", "--lang=fr", "--output-filename=" + filepath.Join("/o", "out.wav")} {
		if !strings.Contains(run, want) {
			t.Errorf("run args lack %s: %s", want, run)
		}
	}
	if strings.Contains(strings.Join(k.RunArgs(l, RunInput{Speed: 1, Text: "x"}), " "), "--lang") {
		t.Error("no language chosen must send no --lang")
	}
	os.Remove(filepath.Join(dir, "voice.bin"))
	if _, err := k.Discover(dir); err == nil {
		t.Error("a model without voice.bin must not load")
	}
}

func TestSupertonicLanguages(t *testing.T) {
	if got := registry["supertonic"].Languages; len(got) != 5 {
		t.Errorf("supertonic 2: %v", got)
	}
	if got := registry["supertonic-3"].Languages; len(got) != 31 {
		t.Errorf("supertonic 3: %d languages", len(got))
	}
}
