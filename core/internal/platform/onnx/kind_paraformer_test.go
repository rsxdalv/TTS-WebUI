package onnx

import (
	"os"
	"path/filepath"
	"testing"
)

// paraformer takes the offline assets only and finds model + tokens in either build.
func TestParaformerMatchesOfflineOnly(t *testing.T) {
	k, ok := registry["paraformer"]
	if !ok {
		t.Fatal("paraformer is not registered")
	}
	var took []string
	for _, e := range snapshotEntries(t) {
		if e.Release == "asr-models" && k.Match(e) {
			took = append(took, e.Name)
		}
	}
	t.Logf("paraformer matches %d: %v", len(took), took)
	if len(took) != 8 {
		t.Errorf("want the 8 offline paraformer assets, got %d: %v", len(took), took)
	}
	for _, n := range took {
		if IsStreaming(n) {
			t.Errorf("%s is streaming", n)
		}
	}
}

func TestParaformerDiscoverPrefersInt8(t *testing.T) {
	k := registry["paraformer"]
	dir := t.TempDir()
	for _, f := range []string{"model.onnx", "model.int8.onnx", "tokens.txt", "am.mvn"} {
		if err := os.WriteFile(filepath.Join(dir, f), nil, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	l, err := k.Discover(dir)
	if err != nil {
		t.Fatal(err)
	}
	if l[RoleModel] != "model.int8.onnx" || l[RoleTokens] != "tokens.txt" {
		t.Errorf("layout %v", l)
	}
	args := k.Args(dir, l)
	if len(args) != 2 || args[0] != "--paraformer="+filepath.Join(dir, "model.int8.onnx") {
		t.Errorf("args %v", args)
	}
}
