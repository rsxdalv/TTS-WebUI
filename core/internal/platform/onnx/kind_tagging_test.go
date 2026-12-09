package onnx

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// Which audio-tagging-models assets the kind takes: all six.
func TestTaggingMatches(t *testing.T) {
	k := registry["tagging"]
	n := 0
	for _, e := range snapshotEntries(t) {
		if e.Release != "audio-tagging-models" {
			continue
		}
		if !k.Match(e) {
			t.Errorf("%s is not taken", e.Name)
			continue
		}
		n++
		if !NeedForEntry(e).Runnable {
			t.Errorf("%s is not runnable", e.Name)
		}
	}
	if n != 6 {
		t.Errorf("%d assets matched, want 6", n)
	}
	// the same word in another release is not a tagging model
	if k.Match(modelcatalog.NewEntry("asr-models", "sherpa-onnx-zipformer-en-2023-06-26.tar.bz2")) {
		t.Error("an ASR zipformer is not a tagger")
	}
}

// What the program printed on Linux (the config line and the timing around the events).
func TestParseTagging(t *testing.T) {
	out := []string{
		`AudioTaggingConfig(model=AudioTaggingModelConfig(zipformer=..., ced="", num_threads=1), top_k=5)`,
		"Start to compute",
		"0: 1: 2: Num threads: 1",
		`AudioEvent(name="Animal", index=72, prob=0.94684)`,
		`AudioEvent(name="Domestic animals, pets", index=73, prob=0.931926)`,
		`AudioEvent(name="Meow", index=83, prob=1.8e-05)`,
	}
	r, err := parseTagging(out, RunInput{})
	if err != nil || len(r.Labels) != 3 {
		t.Fatalf("%+v %v", r, err)
	}
	if r.Labels[1].Name != "Domestic animals, pets" || r.Labels[1].Score != 0.931926 || r.Labels[2].Score != 1.8e-05 {
		t.Fatalf("%+v", r.Labels)
	}
	if _, err := parseTagging([]string{"Start to compute"}, RunInput{}); err == nil {
		t.Fatal("no labels is an error")
	}
}

// The two families differ in the flag only; both archives hold model.onnx,
// model.int8.onnx and the label table.
func TestTaggingLoading(t *testing.T) {
	k := registry["tagging"]
	files := map[string]string{"model.onnx": "m", "model.int8.onnx": "m", "class_labels_indices.csv": "c"}
	for _, tc := range []struct{ asset, readme, flag string }{
		{"sherpa-onnx-zipformer-audio-tagging-2024-04-09.tar.bz2", "# zipformer", "--zipformer-model="},
		{"sherpa-onnx-ced-tiny-audio-tagging-2024-04-19.tar.bz2", "Models are converted from\nhttps://github.com/RicherMans/CED", "--ced-model="},
	} {
		dir := t.TempDir()
		for name, body := range files {
			if err := os.WriteFile(filepath.Join(dir, name), []byte(body), 0o644); err != nil {
				t.Fatal(err)
			}
		}
		if err := os.WriteFile(filepath.Join(dir, "README.md"), []byte(tc.readme), 0o644); err != nil {
			t.Fatal(err)
		}
		l, err := k.Discover(dir)
		if err != nil || l[RoleModel] != "model.int8.onnx" {
			t.Fatalf("%s: %v %v", tc.asset, l, err)
		}
		args := k.Args(dir, l)
		if len(args) != 2 || args[0] != tc.flag+l.Path(dir, RoleModel) || args[1] != "--labels="+l.Path(dir, "Labels") {
			t.Errorf("%s: %v", tc.asset, args)
		}
	}
	if _, err := k.Discover(t.TempDir()); err == nil {
		t.Error("an empty folder is refused")
	}
}

func TestTaggingRoute(t *testing.T) {
	arc := archive("m", map[string]string{"model.int8.onnx": "m", "class_labels_indices.csv": "c"})
	_, h, m := installFake(t, "audio-tagging-models", "sherpa-onnx-zipformer-small-audio-tagging-2024-04-15.tar.bz2", arc)
	t.Setenv("ONNX_FAKE_OUTPUT", "Start to compute\nAudioEvent(name=\"Speech\", index=0, prob=0.8)\nAudioEvent(name=\"Music\", index=137, prob=0.1)")
	w := call(h, "POST", "/api/onnx/analyze", audioBody(m.Package), "tok")
	var res AnalysisResult
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &res) != nil || len(res.Labels) != 2 || res.Labels[0].Name != "Speech" || len(res.Segments) != 0 {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
}
