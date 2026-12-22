package onnx

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// Which catalog names each kind of the recognizer tail takes (counted from the
// committed asr-models list).
func TestAsrTailMatches(t *testing.T) {
	want := map[string]int{
		"asr-dolphin": 4, "asr-omnilingual": 6, "asr-medasr": 2, "asr-w2v-bert": 1, "asr-telespeech": 2, "asr-zipa": 2,
		"asr-tdnn": 1, "asr-firered-ctc": 1, "asr-firered": 3, "asr-funasr-nano": 3, "asr-qwen3": 3,
		"asr-cohere": 3, "asr-icefall": 2, // 2 of the cohere are 2.0 nano, refused
	}
	got, total := map[string]int{}, 0
	for _, e := range snapshotEntries(t) {
		for _, k := range Kinds() {
			if strings.HasPrefix(k.Name, "asr-") && slices.Contains(k.Releases, e.Release) && k.Match(e) {
				got[k.Name]++
				total++
			}
		}
	}
	for name, n := range want {
		if got[name] != n {
			t.Errorf("%s takes %d assets, want %d", name, got[name], n)
		}
	}
	t.Logf("the asr tail takes %d catalog names: %v", total, got)
}

func asrTailKind(t *testing.T, name string) Kind {
	t.Helper()
	k, ok := registry[name]
	if !ok {
		t.Fatalf("no kind %s", name)
	}
	return k
}

func touchAll(t *testing.T, dir string, files ...string) {
	t.Helper()
	for _, f := range files {
		p := filepath.Join(dir, filepath.FromSlash(f))
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, []byte("x"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
}

// One model per way of loading: the files are found (int8 first, sub folders
// too) and named to the right options.
func TestAsrTailDiscoverAndArgs(t *testing.T) {
	cases := []struct {
		kind  string
		files []string
		want  []string
	}{
		{"asr-medasr", []string{"model.onnx", "model.int8.onnx", "tokens.txt"}, []string{"--medasr=%model.int8.onnx", "--tokens=%tokens.txt"}},
		{"asr-zipa", []string{"model.int8.onnx", "tokens.txt"}, []string{"--zipformer-ctc-model=%model.int8.onnx"}},
		{"asr-firered", []string{"encoder.int8.onnx", "decoder.int8.onnx", "tokens.txt"}, []string{"--fire-red-asr-encoder=%encoder.int8.onnx", "--fire-red-asr-decoder=%decoder.int8.onnx"}},
		{"asr-funasr-nano", []string{"encoder_adaptor.int8.onnx", "llm.int8.onnx", "embedding.int8.onnx", "Qwen3-0.6B/vocab.json"}, []string{"--funasr-nano-llm=%llm.int8.onnx", "--funasr-nano-tokenizer=%Qwen3-0.6B"}},
		{"asr-qwen3", []string{"conv_frontend.onnx", "encoder.int8.onnx", "decoder.int8.onnx", "tokenizer/vocab.json"}, []string{"--qwen3-asr-conv-frontend=%conv_frontend.onnx", "--qwen3-asr-tokenizer=%tokenizer"}},
		{"asr-cohere", []string{"encoder.int8.onnx", "encoder.int8.onnx.data", "decoder.int8.onnx", "tokens.txt"}, []string{"--cohere-transcribe-encoder=%encoder.int8.onnx"}},
		{"asr-icefall", []string{"exp/encoder-e.onnx", "exp/encoder-e.int8.onnx", "exp/decoder-e.int8.onnx", "exp/joiner-e.int8.onnx", "data/lang_bpe_500/tokens.txt"}, []string{"--encoder=%exp/encoder-e.int8.onnx", "--joiner=%exp/joiner-e.int8.onnx", "--tokens=%data/lang_bpe_500/tokens.txt"}},
	}
	for _, c := range cases {
		dir := t.TempDir()
		touchAll(t, dir, c.files...)
		k := asrTailKind(t, c.kind)
		l, err := k.Discover(dir)
		if err != nil {
			t.Errorf("%s: %v", c.kind, err)
			continue
		}
		args := k.Args(dir, l)
		for _, w := range c.want {
			flag, file, _ := strings.Cut(w, "=%")
			if !slices.Contains(args, flag+"="+filepath.Join(dir, filepath.FromSlash(file))) {
				t.Errorf("%s: %v has no %s", c.kind, args, w)
			}
		}
	}
	// a model archive missing its tokens is said so
	dir := t.TempDir()
	touchAll(t, dir, "model.int8.onnx")
	if _, err := asrTailKind(t, "asr-dolphin").Discover(dir); err == nil {
		t.Error("a dolphin model without tokens.txt is refused")
	}
}

func TestAsrTailRunArgsAndRefusals(t *testing.T) {
	in := RunInput{Wav: "in.wav", Options: map[string]string{"language": "de"}}
	if a := asrTailKind(t, "asr-cohere").RunArgs(nil, in); !slices.Equal(a, []string{"--cohere-transcribe-language=de", "in.wav"}) {
		t.Errorf("cohere: %v", a)
	}
	in.Options = nil
	if a := asrTailKind(t, "asr-cohere").RunArgs(nil, in); a[0] != "--cohere-transcribe-language=en" {
		t.Errorf("cohere has to be given a language: %v", a)
	}
	if k := asrTailKind(t, "asr-tdnn"); k.InputRate != 8000 {
		t.Errorf("tdnn yesno wants 8 kHz, has %d", k.InputRate)
	}
	e := modelcatalog.NewEntry("asr-models", "sherpa-onnx-funasr-nano-fp16-2025-12-30.tar.bz2")
	if asrTailKind(t, "asr-funasr-nano").Refuse(e) != "" {
		t.Error("the fp16 build ran and is not refused")
	}
	w2v := modelcatalog.NewEntry("asr-models", "sherpa-onnx-w2v-bert-ctc-gl-int8-2026-11-20.tar.bz2")
	// w2v-bert runs on v2.0.4 only: v1.13.8 and v2.0.3 reject it (testdata/help-v2)
	wk := asrTailKind(t, "asr-w2v-bert")
	if wk.Refuse(w2v) != "" || len(wk.Engines) != 1 || wk.Engines[0] != "v2.0.4" || !wk.Match(w2v) || asrTailKind(t, "asr-medasr").Match(w2v) {
		t.Errorf("w2v-bert: refused %q, engines %v", wk.Refuse(w2v), wk.Engines)
	}
	if _, err := EngineArchive(wk.Engines[0], "windows", "amd64"); err != nil {
		t.Errorf("the engine of w2v-bert is not pinned for Windows: %v", err)
	}
	if n := NeedForEntry(w2v); !n.Runnable || n.Engine != "v2.0.4" || n.Kind != "asr-w2v-bert" {
		t.Errorf("w2v-bert need: %+v", n)
	}
	if got := wk.Args("d", Layout{RoleModel: "model.int8.onnx", RoleTokens: "tokens.txt"}); len(got) != 2 || !strings.HasPrefix(got[0], "--w2v-bert-ctc=") {
		t.Errorf("w2v-bert args: %v", got)
	}
	if r := asrTailKind(t, "asr-medasr").Refuse(modelcatalog.NewEntry("asr-models", "sherpa-onnx-medasr-ctc-en-int8-2025-12-25.tar.bz2")); r != "" {
		t.Errorf("medasr runs: %q", r)
	}
	// rumble says which language it heard before the text
	res, err := asrTailKind(t, "asr-qwen3").Parse([]string{`{"text": "language English. The quick brown fox.", "tokens": []}`}, RunInput{})
	if err != nil || res.Text != "The quick brown fox." || len(res.Labels) != 1 || res.Labels[0].Name != "English" {
		t.Errorf("rumble: %+v %v", res, err)
	}
}
