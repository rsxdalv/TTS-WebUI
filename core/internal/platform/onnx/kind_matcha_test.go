package onnx

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

// matcha takes the five catalog models and asks for the vocoder each needs.
func TestMatchaTakesFiveModels(t *testing.T) {
	k := registry["matcha"]
	var got []string
	for _, e := range snapshotEntries(t) {
		if slices.Contains(k.Releases, e.Release) && k.Match(e) {
			got = append(got, e.Name)
			n := NeedForEntry(e)
			if !n.Runnable || n.Kind != "matcha" {
				t.Errorf("%s: %+v", e.Name, n)
			}
			deps := k.Needs(e)
			want := "vocos-22khz-univ.onnx"
			if strings.Contains(e.Name, "zh-en") {
				want = "vocos-16khz-univ.onnx"
			}
			if len(deps) != 1 || deps[0].Name != want || deps[0].Release != "vocoder-models" {
				t.Errorf("%s needs %+v, want %s", e.Name, deps, want)
			}
		}
	}
	if len(got) != 5 {
		t.Errorf("matcha takes %d models, want 5: %v", len(got), got)
	}
	t.Logf("matcha takes %v", got)
}

// Layouts of the three archive shapes: espeak only, lexicon + fsts, both.
func TestMatchaDiscoverAndArgs(t *testing.T) {
	k := registry["matcha"]
	mk := func(files ...string) string {
		d := t.TempDir()
		for _, f := range files {
			p := filepath.Join(d, f)
			_ = os.MkdirAll(filepath.Dir(p), 0o755)
			if err := os.WriteFile(p, []byte("x"), 0o644); err != nil {
				t.Fatal(err)
			}
		}
		return d
	}
	cases := []struct {
		name     string
		files    []string
		want     []string
		wantNone []string
	}{
		{"english", []string{"model-steps-3.onnx", "tokens.txt", "espeak-ng-data/en_dict"},
			[]string{"--matcha-data-dir=", "--matcha-acoustic-model="}, []string{"--matcha-lexicon=", "--tts-rule-fsts="}},
		{"baker", []string{"model-steps-3.onnx", "tokens.txt", "lexicon.txt", "phone.fst", "date.fst", "number.fst", "dict/jieba.dict.utf8"},
			[]string{"--matcha-lexicon=", "--tts-rule-fsts="}, []string{"--matcha-data-dir="}},
		{"zh-en", []string{"model-steps-3.onnx", "tokens.txt", "lexicon.txt", "espeak-ng-data/en_dict", "phone-zh.fst", "date-zh.fst", "number-zh.fst"},
			[]string{"--matcha-lexicon=", "--matcha-data-dir=", "--tts-rule-fsts="}, nil},
	}
	for _, c := range cases {
		dir := mk(c.files...)
		l, err := k.Discover(dir)
		if err != nil {
			t.Fatalf("%s: %v", c.name, err)
		}
		l[roleVocoder] = "deps/Vocoder/voc.onnx"
		args := strings.Join(k.Args(dir, l), "\n")
		for _, w := range c.want {
			if !strings.Contains(args, w) {
				t.Errorf("%s: no %s in\n%s", c.name, w, args)
			}
		}
		for _, w := range c.wantNone {
			if strings.Contains(args, w) {
				t.Errorf("%s: unexpected %s in\n%s", c.name, w, args)
			}
		}
		if !strings.Contains(args, "--matcha-vocoder="+filepath.Join(dir, "deps", "Vocoder", "voc.onnx")) {
			t.Errorf("%s: vocoder missing in\n%s", c.name, args)
		}
	}
	if _, err := k.Discover(mk("model.onnx", "tokens.txt")); err == nil {
		t.Error("a model with no espeak data and no lexicon should be refused")
	}
}
