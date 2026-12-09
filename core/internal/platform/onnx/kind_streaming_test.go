package onnx

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// What streaming takes from the committed lists: the streaming names of asr-models
// and the old lstm ones, nothing offline, fp16 listed as refused.
func TestStreamingMatchesTheStreamingAssets(t *testing.T) {
	matched, runnable := 0, 0
	for _, e := range snapshotEntries(t) {
		k, ok := kindFor(e)
		if !ok || k.Name != "streaming" {
			continue
		}
		matched++
		if NeedForEntry(e).Runnable {
			runnable++
		}
		if e.Release != "asr-models" {
			t.Errorf("%s is from %s", e.Name, e.Release)
		}
		if !IsStreaming(e.Name) && !strings.HasPrefix(e.Name, "sherpa-onnx-lstm-") {
			t.Errorf("%s is not a streaming name", e.Name)
		}
	}
	t.Logf("streaming matches %d assets, %d of them runnable", matched, runnable)
	if matched < 100 || runnable < 90 {
		t.Errorf("only %d matched, %d runnable", matched, runnable)
	}
	for name, want := range map[string]string{
		"sherpa-onnx-streaming-zipformer-en-2023-06-26.tar.bz2":                  "streaming",
		"sherpa-onnx-lstm-en-2023-02-17.tar.bz2":                                 "streaming",
		"sherpa-onnx-nemo-parakeet-unified-en-0.6b-int8-streaming-240ms.tar.bz2": "streaming",
		"sherpa-onnx-streaming-zipformer-zh-fp16-2025-06-30.tar.bz2":             "streaming",
		"sherpa-onnx-conformer-en-2023-03-18.tar.bz2":                            "", // an offline transducer
		"sherpa-onnx-whisper-tiny.en.tar.bz2":                                    "whisper",
	} {
		e := modelcatalog.NewEntry("asr-models", name)
		k, ok := kindFor(e)
		if got := map[bool]string{true: k.Name}[ok]; got != want {
			t.Errorf("%s: kind %q, want %q", name, got, want)
		}
	}
	if n := NeedForEntry(modelcatalog.NewEntry("asr-models", "sherpa-onnx-streaming-zipformer-zh-fp16-2025-06-30.tar.bz2")); n.Runnable || n.Reason == "" {
		t.Errorf("fp16 should be refused with a reason: %+v", n)
	}
}

// The files of each way of loading, in a folder named as the installer names it,
// give the layout and the options the program is started with.
func TestStreamingDiscoverAndArgs(t *testing.T) {
	k := registry["streaming"]
	for _, c := range []struct {
		asset string
		files []string
		args  []string
	}{
		{"sherpa-onnx-streaming-zipformer-en-2023-06-26",
			[]string{"tokens.txt", "encoder-e.onnx", "encoder-e.int8.onnx", "decoder-e.onnx", "decoder-e.int8.onnx", "joiner-e.onnx", "joiner-e.int8.onnx", "bpe.model"},
			[]string{"--encoder=encoder-e.int8.onnx", "--decoder=decoder-e.int8.onnx", "--joiner=joiner-e.int8.onnx"}},
		{"sherpa-onnx-streaming-paraformer-bilingual-zh-en",
			[]string{"tokens.txt", "encoder.onnx", "encoder.int8.onnx", "decoder.onnx", "decoder.int8.onnx"},
			[]string{"--paraformer-encoder=encoder.int8.onnx", "--paraformer-decoder=decoder.int8.onnx"}},
		{"sherpa-onnx-streaming-zipformer-ctc-small-2024-03-18",
			[]string{"tokens.txt", "ctc-epoch-30.onnx", "ctc-epoch-30.int8.onnx", "HLG.fst", "words.txt"},
			[]string{"--zipformer2-ctc-model=ctc-epoch-30.int8.onnx"}},
		{"sherpa-onnx-streaming-zipformer-ctc-zh-int8-2025-06-30",
			[]string{"tokens.txt", "model.int8.onnx"},
			[]string{"--zipformer2-ctc-model=model.int8.onnx"}},
		{"sherpa-onnx-nemo-streaming-fast-conformer-ctc-en-80ms-int8",
			[]string{"tokens.txt", "model.int8.onnx"},
			[]string{"--nemo-ctc-model=model.int8.onnx"}},
		{"sherpa-onnx-streaming-t-one-russian-2025-09-08",
			[]string{"tokens.txt", "model.onnx", "LICENSE"},
			[]string{"--t-one-ctc-model=model.onnx"}},
	} {
		dir := filepath.Join(t.TempDir(), dirFor(c.asset)+".new") // where the installer probes
		if err := os.MkdirAll(dir, 0o755); err != nil {
			t.Fatal(err)
		}
		for _, f := range c.files {
			if err := os.WriteFile(filepath.Join(dir, f), nil, 0o644); err != nil {
				t.Fatal(err)
			}
		}
		l, err := k.Discover(dir)
		if err != nil {
			t.Errorf("%s: %v", c.asset, err)
			continue
		}
		got := strings.ReplaceAll(strings.Join(k.Args(dir, l), " "), dir+string(filepath.Separator), "")
		want := strings.Join(append([]string{"--tokens=tokens.txt"}, c.args...), " ")
		if got != want {
			t.Errorf("%s:\n got %s\nwant %s", c.asset, got, want)
		}
	}
	if _, err := k.Discover(t.TempDir()); err == nil {
		t.Error("an empty folder is not a model")
	}
}
