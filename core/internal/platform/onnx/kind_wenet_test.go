package onnx

import (
	"os"
	"path/filepath"
	"slices"
	"testing"
)

// Which catalog names the wenet kind takes: the nine WeNet CTC archives and none
// of the zipformer-wenetspeech ones.
func TestWenetMatchesTheWenetArchives(t *testing.T) {
	k, ok := registry["wenet"]
	if !ok {
		t.Fatal("wenet is not registered")
	}
	var got []string
	for _, e := range snapshotEntries(t) {
		if e.Release == "asr-models" && k.Match(e) {
			got = append(got, e.Name)
		}
	}
	t.Logf("wenet matches %d: %v", len(got), got)
	if len(got) != 9 {
		t.Errorf("want 9 wenet models, got %d", len(got))
	}
	for _, n := range got {
		if slices.Contains([]string{"icefall-asr-zipformer-wenetspeech-20230615.tar.bz2"}, n) {
			t.Errorf("%s is a zipformer", n)
		}
	}
}

func TestWenetDiscover(t *testing.T) {
	k := registry["wenet"]
	for name, tc := range map[string]struct {
		files []string
		want  string
		fail  bool
	}{
		"int8 only":                {[]string{"model.int8.onnx", "tokens.txt"}, "model.int8.onnx", false},
		"plain only":               {[]string{"model.onnx", "tokens.txt"}, "model.onnx", false},
		"old archive with streams": {[]string{"model.onnx", "model.int8.onnx", "model-streaming.onnx", "model-streaming.int8.onnx", "tokens.txt"}, "model.int8.onnx", false},
		"no tokens":                {[]string{"model.onnx"}, "", true},
		"only streaming":           {[]string{"model-streaming.onnx", "tokens.txt"}, "", true},
	} {
		dir := t.TempDir()
		for _, f := range tc.files {
			if err := os.WriteFile(filepath.Join(dir, f), nil, 0o644); err != nil {
				t.Fatal(err)
			}
		}
		l, err := k.Discover(dir)
		if tc.fail {
			if err == nil {
				t.Errorf("%s: want an error", name)
			}
			continue
		}
		if err != nil || l[RoleModel] != tc.want {
			t.Errorf("%s: got %v, %v; want %s", name, l, err, tc.want)
		}
	}
}
