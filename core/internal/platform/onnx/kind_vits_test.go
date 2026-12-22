package onnx

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// Which catalog names the vits kind takes, by collection.
func TestVitsMatchesTheCollections(t *testing.T) {
	k := registry["vits"]
	count := map[string]int{}
	runnable := 0
	for _, e := range snapshotEntries(t) {
		if e.Release != "tts-models" || !k.Match(e) {
			continue
		}
		count[e.Family]++
		if NeedForEntry(e).Runnable {
			runnable++
		}
	}
	t.Logf("vits takes %v, %d runnable", count, runnable)
	for _, fam := range []string{"piper", "coqui", "mimic3", "mms", "melo", "vits"} {
		if count[fam] == 0 {
			t.Errorf("no %s model matched", fam)
		}
	}
}

func writeVITSFiles(t *testing.T, dir string, names ...string) {
	t.Helper()
	for _, n := range names {
		p := filepath.Join(dir, filepath.FromSlash(n))
		if strings.HasSuffix(n, "/") {
			if err := os.MkdirAll(p, 0o755); err != nil {
				t.Fatal(err)
			}
			continue
		}
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, []byte("x"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
}

func TestVitsDiscoverAndArgs(t *testing.T) {
	k := registry["vits"]
	for name, c := range map[string]struct {
		files []string
		want  []string // option prefixes that must be present
		not   []string // and absent
	}{
		"piper": {[]string{"a.onnx", "a.onnx.json", "tokens.txt", "espeak-ng-data/"},
			[]string{"--vits-model=", "--vits-tokens=", "--vits-data-dir="}, []string{"--vits-lexicon=", "--tts-rule"}},
		"coqui/mms": {[]string{"model.onnx", "tokens.txt", "config.json"},
			[]string{"--vits-model=", "--vits-tokens="}, []string{"--vits-data-dir=", "--vits-lexicon="}},
		"melo": {[]string{"model.onnx", "tokens.txt", "lexicon.txt", "date.fst", "phone.fst", "dict/jieba.dict.utf8"},
			[]string{"--vits-lexicon=", "--vits-dict-dir=", "--tts-rule-fsts="}, []string{"--vits-data-dir="}},
		"vctk plain and int8": {[]string{"vits-vctk.onnx", "vits-vctk.int8.onnx", "tokens.txt", "lexicon.txt"},
			[]string{"--vits-model="}, nil},
		"icefall with far": {[]string{"model.onnx", "tokens.txt", "lexicon.txt", "number.fst", "rule.far"},
			[]string{"--tts-rule-fsts=", "--tts-rule-fars="}, nil},
	} {
		dir := t.TempDir()
		writeVITSFiles(t, dir, c.files...)
		l, err := k.Discover(dir)
		if err != nil {
			t.Errorf("%s: %v", name, err)
			continue
		}
		args := strings.Join(k.Args(dir, l), "\n")
		for _, w := range c.want {
			if !strings.Contains(args, w) {
				t.Errorf("%s: no %s in %v", name, w, args)
			}
		}
		for _, n := range c.not {
			if strings.Contains(args, n) {
				t.Errorf("%s: unexpected %s in %v", name, n, args)
			}
		}
		if name == "vctk plain and int8" && l[RoleModel] != "vits-vctk.onnx" {
			t.Errorf("model %q, want the plain build", l[RoleModel])
		}
	}
	dir := t.TempDir()
	writeVITSFiles(t, dir, "model.onnx")
	if _, err := k.Discover(dir); err == nil {
		t.Error("a model without tokens.txt was accepted")
	}
}
