package onnx

import (
	"net/url"
	"path"
	"slices"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

const kittenASRPackage = "tts_webui_onnx.kitten_asr_small_enhanced"

// The files of the pinned model are found the way every Qwen3-ASR layout is, and the options
// name them.
func TestKittenASRDiscoverAndArgs(t *testing.T) {
	k := asrTailKind(t, "asr-kitten")
	dir := t.TempDir()
	touchAll(t, dir, "conv_frontend.onnx", "encoder.int8.onnx", "decoder.int8.onnx", "tokenizer/vocab.json")
	l, err := k.Discover(dir)
	if err != nil {
		t.Fatal(err)
	}
	args := strings.Join(k.Args(dir, l), "\n")
	for _, want := range []string{"--qwen3-asr-conv-frontend=", "conv_frontend.onnx", "--qwen3-asr-encoder=", "encoder.int8.onnx",
		"--qwen3-asr-decoder=", "decoder.int8.onnx", "--qwen3-asr-tokenizer=", "tokenizer"} {
		if !strings.Contains(args, want) {
			t.Errorf("args have no %q: %s", want, args)
		}
	}
	if _, err := k.Discover(t.TempDir()); err == nil {
		t.Error("an empty folder is not a model")
	}
}

// Kitten's fixed prompt goes in as the hotwords (the system message), with room for tagged text,
// and the user has no option that could replace it.
func TestKittenASRRunArgs(t *testing.T) {
	k := asrTailKind(t, "asr-kitten")
	a := k.RunArgs(nil, RunInput{Wav: "in.wav"})
	want := []string{"--qwen3-asr-hotwords=Reference Transcript: \nEnriched Transcript:", "--qwen3-asr-max-total-len=1024", "--qwen3-asr-max-new-tokens=384", "in.wav"}
	if !slices.Equal(a, want) {
		t.Errorf("run args %q, want %q", a, want)
	}
	if len(k.Options) != 0 {
		t.Errorf("no option may replace the prompt: %v", k.Options)
	}
	if k.MaxSeconds != 30 || k.InputRate != 16000 || !k.Mono {
		t.Errorf("clip limits: %v s, %d Hz, mono %v", k.MaxSeconds, k.InputRate, k.Mono)
	}
	// 30 s are about 375 audio tokens: the prompt, the audio and the new tokens fit in the decoder's 1024
	if 375+60+384 > 1024 {
		t.Error("a 30 s clip does not fit")
	}
}

// The tags stay in the text; the accent is a label as well.
func TestKittenASRParse(t *testing.T) {
	k := asrTailKind(t, "asr-kitten")
	text := `[Happy]Joyful, we (actually) won the grant.[/Happy] [Accent='american-english']`
	r, err := k.Parse([]string{`{"text": "` + strings.ReplaceAll(text, `'`, `'`) + `", "tokens": []}`}, RunInput{})
	if err != nil {
		t.Fatal(err)
	}
	if r.Text != text {
		t.Errorf("the text was changed: %q", r.Text)
	}
	if len(r.Labels) != 1 || r.Labels[0].Name != "accent: american-english" {
		t.Errorf("labels %+v", r.Labels)
	}
	r, err = k.Parse([]string{`{"text": "No tags here.", "tokens": []}`}, RunInput{})
	if err != nil || len(r.Labels) != 0 || r.Text != "No tags here." {
		t.Errorf("plain text: %+v %v", r, err)
	}
}

// No catalog asset of the asr-models release is taken by this kind, and it takes no asset
// of the other Qwen3-ASR family (TestKindsDoNotOverlap checks the whole list).
func TestKittenASRMatchesOnlyItsOwnName(t *testing.T) {
	k := asrTailKind(t, "asr-kitten")
	for _, e := range snapshotEntries(t) {
		if slices.Contains(k.Releases, e.Release) && k.Match(e) {
			t.Errorf("%s is taken by asr-kitten", e.Name)
		}
	}
	own := modelcatalog.NewEntry("asr-models", "sherpa-onnx-kitten-asr-small-enhanced-int8-2026-12-10.tar.bz2")
	q := modelcatalog.NewEntry("asr-models", "sherpa-onnx-qwen3-asr-0.6B-int8-2026-03-25.tar.bz2")
	if !k.Match(own) || k.Match(q) || asrTailKind(t, "asr-qwen3").Match(own) {
		t.Error("asr-kitten and asr-qwen3 must each take only their own")
	}
}

// The pin: a kind this version has, files its layout names, a checksum, and a download
// from the Hugging Face repo of the conversion.
func TestKittenASRPin(t *testing.T) {
	m, ok := ModelFor(kittenASRPackage)
	if !ok {
		t.Fatal("the model is not pinned")
	}
	k, ok := registry[m.Kind]
	if !ok || k.Shape != ShapeTranscribe {
		t.Fatalf("kind %q: %v", m.Kind, ok)
	}
	if m.Engine != runtimeV204 || !slices.Contains(k.Engines, m.Engine) {
		t.Errorf("engine %q, the kind runs on %v", m.Engine, k.Engines)
	}
	u, err := url.Parse(m.Archive.URL)
	if err != nil || u.Scheme != "https" || u.Host != "huggingface.co" || !strings.HasPrefix(u.Path, "/rsxdalv/kitten-asr-small-enhanced-onnx/resolve/") {
		t.Errorf("url %q", m.Archive.URL)
	}
	if !strings.HasSuffix(path.Base(u.Path), ".tar.bz2") || !sha256Re.MatchString(m.Archive.SHA256) || m.Archive.Size < 100<<20 || m.Archive.Size > maxModelBytes {
		t.Errorf("archive %+v", m.Archive)
	}
	// the files the install checks are the ones the layout names (the folder is the archive's)
	dir := t.TempDir()
	touchAll(t, dir, m.Files...)
	touchAll(t, dir, "tokenizer/vocab.json")
	l, err := k.Discover(dir)
	if err != nil {
		t.Fatal(err)
	}
	for role, f := range m.Layout {
		if l[role] != f {
			t.Errorf("layout %s: pinned %q, found %q", role, f, l[role])
		}
	}
	if len(m.Layout) != len(l) {
		t.Errorf("pinned layout %v, discovered %v", m.Layout, l)
	}
	if !strings.Contains(strings.ToLower(m.License), "apache") {
		t.Errorf("licence %q", m.License)
	}
}
