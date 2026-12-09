package onnx

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// The seven kokoro catalog names are matched (six kokoro, one Nabra) and none is
// refused.
func TestKokoroMatchesTheCatalog(t *testing.T) {
	k := registry["kokoro"]
	var got []string
	for _, e := range snapshotEntries(t) {
		if e.Release == "tts-models" && k.Match(e) {
			got = append(got, e.Name)
			if r := k.Refuse(e); r != "" {
				t.Errorf("%s refused: %s", e.Name, r)
			}
		}
	}
	if len(got) != 7 {
		t.Errorf("kokoro takes %d catalog names, want 7: %v", len(got), got)
	}
	t.Logf("%d names: %v", len(got), got)
}

// Discover and Args for the two layouts: a plain archive and a multi-language one.
func TestKokoroLayouts(t *testing.T) {
	k := registry["kokoro"]
	mk := func(files ...string) string {
		dir := t.TempDir()
		for _, f := range files {
			p := filepath.Join(dir, f)
			if strings.HasSuffix(f, "/") {
				os.MkdirAll(p, 0o755)
			} else {
				os.WriteFile(p, []byte("x"), 0o644)
			}
		}
		return dir
	}

	plain := mk("model.int8.onnx", "voices.bin", "tokens.txt", "espeak-ng-data/", "README.md")
	l, err := k.Discover(plain)
	if err != nil {
		t.Fatal(err)
	}
	args := strings.Join(k.Args(plain, l), " ")
	for _, bad := range []string{"--kokoro-lexicon", "--tts-rule-fsts"} {
		if strings.Contains(args, bad) {
			t.Errorf("plain model gets %s: %s", bad, args)
		}
	}
	for _, want := range []string{"--kokoro-model=", "--kokoro-voices=", "--kokoro-tokens=", "--kokoro-data-dir="} {
		if !strings.Contains(args, want) {
			t.Errorf("missing %s: %s", want, args)
		}
	}

	multi := mk("model.int8.onnx", "voices.bin", "tokens.txt", "espeak-ng-data/", "lexicon-us-en.txt", "lexicon-zh.txt", "date-zh.fst", "number-zh.fst")
	l, err = k.Discover(multi)
	if err != nil {
		t.Fatal(err)
	}
	args = strings.Join(k.Args(multi, l), " ")
	if !strings.Contains(args, "--kokoro-lexicon="+filepath.Join(multi, "lexicon-us-en.txt")+","+filepath.Join(multi, "lexicon-zh.txt")) ||
		!strings.Contains(args, "--tts-rule-fsts="+filepath.Join(multi, "date-zh.fst")+","+filepath.Join(multi, "number-zh.fst")) {
		t.Errorf("multi-language args: %s", args)
	}

	if _, err := k.Discover(mk("model.onnx", "tokens.txt", "espeak-ng-data/")); err == nil {
		t.Error("an archive without voices.bin was accepted")
	}
}
