package onnx

import (
	"strings"
	"testing"
)

// The kitten kind takes every Kitten asset of tts-models, the fp16 builds
// included (nano and mini fp16 were run for real on v1.13.8, CPU).
func TestKittenFp16Matches(t *testing.T) {
	k := registry["kitten"]
	matched, fp16, refused := 0, 0, 0
	for _, e := range snapshotEntries(t) {
		if e.Release != "tts-models" || !k.Match(e) {
			continue
		}
		matched++
		if strings.Contains(e.Name, "fp16") {
			fp16++
		}
		if k.Refuse != nil && k.Refuse(e) != "" {
			refused++
			t.Errorf("%s is refused", e.Name)
		}
	}
	t.Logf("kitten matches %d assets, %d fp16, %d refused", matched, fp16, refused)
	if fp16 != 3 {
		t.Errorf("fp16 assets: %d, want 3", fp16)
	}
}
