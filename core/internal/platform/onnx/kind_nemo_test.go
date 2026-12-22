package onnx

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

// The unit takes the 57 offline NeMo assets of asr-models and none of the streaming
// ones (those are the streaming unit's).
func TestNemoMatches(t *testing.T) {
	k := registry["nemo"]
	matched, refused := 0, 0
	for _, e := range snapshotEntries(t) {
		if e.Release != "asr-models" || !k.Match(e) {
			continue
		}
		matched++
		if IsStreaming(e.Name) || strings.Contains(e.Name, "nemotron") {
			t.Errorf("%s is streaming", e.Name)
		}
		if k.Refuse(e) != "" {
			refused++
		}
	}
	t.Logf("nemo matches %d assets, %d refused (fp16)", matched, refused)
	if matched != 57 {
		t.Errorf("matched %d, want 57", matched)
	}
}

func TestNemoDiscoverAndArgs(t *testing.T) {
	k := registry["nemo"]
	for _, tc := range []struct {
		name  string
		files []string
		want  []string // fragments of the arguments
		lang  bool     // canary takes language options
	}{
		{"ctc", []string{"model.int8.onnx", "model.onnx", "tokens.txt"}, []string{"--nemo-ctc-model=", "model.int8.onnx"}, false},
		{"transducer", []string{"encoder.int8.onnx", "decoder.int8.onnx", "joiner.int8.onnx", "tokens.txt"}, []string{"--joiner=", "--model-type=nemo_transducer"}, false},
		{"transducer with a plain decoder", []string{"encoder.int8.onnx", "decoder.onnx", "joiner.onnx", "tokens.txt"}, []string{"--decoder=", "decoder.onnx", "--model-type=nemo_transducer"}, false},
		{"canary", []string{"encoder.int8.onnx", "decoder.int8.onnx", "tokens.txt"}, []string{"--canary-encoder=", "--canary-decoder="}, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			dir := t.TempDir()
			for _, f := range tc.files {
				if err := os.WriteFile(filepath.Join(dir, f), nil, 0o644); err != nil {
					t.Fatal(err)
				}
			}
			l, err := k.Discover(dir)
			if err != nil {
				t.Fatal(err)
			}
			args := strings.Join(k.Args(dir, l), " ")
			for _, w := range tc.want {
				if !strings.Contains(args, w) {
					t.Errorf("args %q lack %q", args, w)
				}
			}
			if !strings.Contains(args, "--tokens="+filepath.Join(dir, "tokens.txt")) {
				t.Errorf("args %q lack the tokens", args)
			}
			run := k.RunArgs(l, RunInput{Wav: "in.wav", Options: map[string]string{"language": "de", "target_language": "en"}})
			if tc.lang != slices.Contains(run, "--canary-src-lang=de") {
				t.Errorf("run args %v: canary languages = %v", run, tc.lang)
			}
			if run[len(run)-1] != "in.wav" {
				t.Errorf("the clip is not last: %v", run)
			}
		})
	}
}

func TestNemoDiscoverWithoutTokens(t *testing.T) {
	dir := t.TempDir()
	os.WriteFile(filepath.Join(dir, "model.onnx"), nil, 0o644)
	if _, err := registry["nemo"].Discover(dir); err == nil {
		t.Error("an archive without tokens.txt was accepted")
	}
}
