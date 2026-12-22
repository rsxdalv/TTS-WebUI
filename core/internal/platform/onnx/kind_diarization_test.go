package onnx

import (
	"os"
	"path/filepath"
	"slices"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// The kind runs exactly the three pyannote-style assets of the speaker-segmentation-models
// release (the two Nemotron builds are listed, refused), and none of the embedding models.
func TestDiarizationMatches(t *testing.T) {
	var took, runnable []string
	for _, e := range snapshotEntries(t) {
		if k, ok := kindFor(e); ok && k.Name == "diarization" {
			took = append(took, e.Name)
			if NeedForEntry(e).Runnable {
				runnable = append(runnable, e.Name)
			}
		}
	}
	slices.Sort(runnable)
	want := []string{
		"sherpa-onnx-pyannote-segmentation-3-0.tar.bz2",
		"sherpa-onnx-reverb-diarization-v1.tar.bz2",
		"sherpa-onnx-reverb-diarization-v2.tar.bz2",
	}
	if !slices.Equal(runnable, want) || len(took) != 5 {
		t.Fatalf("matched %v, runnable %v", took, runnable)
	}
	t.Logf("diarization takes %d: %v", len(took), took)
	// the embedding models are in the catalog (Needs installs them by name)
	if _, ok := kindFor(modelcatalog.NewEntry("speaker-recongition-models", diarizationEmbedding)); ok {
		t.Error("an embedding model is not a diarization model")
	}
	found := false
	for _, e := range snapshotEntries(t) {
		if e.Name == diarizationEmbedding {
			found = sha256Re.MatchString(e.SHA256)
		}
	}
	if !found {
		t.Error("the embedding model is not in the committed list with a checksum")
	}
	k := registry["diarization"]
	n := k.Needs(modelcatalog.NewEntry("speaker-segmentation-models", want[0]))
	if len(n) != 1 || n[0].Role != RoleEmbedding || n[0].Name != diarizationEmbedding {
		t.Errorf("needs %+v", n)
	}
}

func TestDiarizationDiscover(t *testing.T) {
	dir := t.TempDir()
	for _, f := range []string{"model.onnx", "model.int8.onnx", "sym_shape_infer_temp.onnx", "run.sh"} {
		_ = os.WriteFile(filepath.Join(dir, f), nil, 0o644)
	}
	k := registry["diarization"]
	l, err := k.Discover(dir)
	if err != nil || l[RoleModel] != "model.int8.onnx" {
		t.Fatalf("%v %v: the int8 build, not the shape-inference leftover", l, err)
	}
	l[RoleEmbedding] = "deps/Embedding/e.onnx"
	args := k.Args(dir, l)
	if len(args) != 2 || args[0] != "--segmentation.pyannote-model="+filepath.Join(dir, "model.int8.onnx") ||
		args[1] != "--embedding.model="+filepath.Join(dir, "deps", "Embedding", "e.onnx") {
		t.Errorf("%v", args)
	}
}

func TestDiarizationRunArgs(t *testing.T) {
	k := registry["diarization"]
	for _, c := range []struct {
		opts map[string]string
		want []string
	}{
		{nil, []string{"a.wav"}},
		{map[string]string{"num_speakers": "4"}, []string{"--clustering.num-clusters=4", "a.wav"}},
		{map[string]string{"num_speakers": "4", "threshold": "0.8"}, []string{"--clustering.num-clusters=4", "a.wav"}}, // a count wins, as in the program
		{map[string]string{"threshold": "0.8"}, []string{"--clustering.cluster-threshold=0.8", "a.wav"}},
		{map[string]string{"num_speakers": "0", "threshold": "0.8"}, []string{"--clustering.cluster-threshold=0.8", "a.wav"}},
		{map[string]string{"num_speakers": "abc"}, []string{"a.wav"}},
	} {
		if got := k.RunArgs(nil, RunInput{Wav: "a.wav", Options: c.opts}); !slices.Equal(got, c.want) {
			t.Errorf("%v: %v, want %v", c.opts, got, c.want)
		}
	}
}

// Parse finds the turns anywhere in the output (the order of stdout and stderr
// differs between systems); the lines are those of a real run.
func TestDiarizationParse(t *testing.T) {
	k := registry["diarization"]
	r, err := k.Parse([]string{
		"/x/sherpa-onnx-offline-speaker-diarization --segmentation.pyannote-model=model.onnx a.wav",
		"OfflineSpeakerDiarizationConfig(segmentation=OfflineSpeakerSegmentationModelConfig(pyannote=...), min_duration_on=0.3)",
		"12.907 -- 16.990 speaker_03",
		"0.318 -- 6.865 speaker_00",
		"Started",
		"Done!",
		"Duration : 57.267 s",
		"RTF = 12.5/57.3 = 0.218",
	}, RunInput{})
	if err != nil || len(r.Segments) != 2 {
		t.Fatalf("%+v %v", r, err)
	}
	if s := r.Segments[0]; s.Start != 12.907 || s.End != 16.99 || s.Label != "speaker_03" {
		t.Errorf("%+v", s)
	}
	if r, err := k.Parse([]string{"Started", "Done!"}, RunInput{}); err != nil || len(r.Segments) != 0 {
		t.Errorf("no speech is no segments: %+v %v", r, err)
	}
}
