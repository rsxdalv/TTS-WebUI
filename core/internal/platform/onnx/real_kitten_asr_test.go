package onnx

import (
	"context"
	"os"
	"runtime"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform"
)

// TestRealKittenASR installs the pinned sherpa-onnx v2.0.4 runtime and the pinned
// Kitten-ASR Small Enhanced model (about 860 MB from Hugging Face, checked against the
// pinned checksum) into ONNX_REAL_KITTEN_ASR, a scratch folder, and transcribes the
// 16-bit PCM WAV in ONNX_REAL_WAV with the real program, through the same path a page
// request takes. Opt-in: it needs the network and a few GB of disk.
//
// The default engine (v1.13.8) is pinned for Windows only, so on another OS the v2.0.4
// archive stands in for it (the model runs on v2.0.4 either way).
func TestRealKittenASR(t *testing.T) {
	dir, wav := os.Getenv("ONNX_REAL_KITTEN_ASR"), os.Getenv("ONNX_REAL_WAV")
	if dir == "" || wav == "" {
		t.Skip("set ONNX_REAL_KITTEN_ASR (a scratch folder) and ONNX_REAL_WAV (a short 16-bit PCM clip) to run the real model")
	}
	audio, err := os.ReadFile(wav)
	if err != nil {
		t.Fatal(err)
	}
	root, err := paths.New(dir)
	if err != nil {
		t.Fatal(err)
	}
	m, ok := ModelFor(kittenASRPackage)
	if !ok {
		t.Fatal("not pinned")
	}
	opts := Options{Root: root}
	if _, err := ArchiveFor(runtime.GOOS, runtime.GOARCH); err != nil {
		a, err := EngineArchive(m.Engine, runtime.GOOS, runtime.GOARCH)
		if err != nil {
			t.Skipf("no pinned runtime for %s/%s: %v", runtime.GOOS, runtime.GOARCH, err)
		}
		opts.Runtime = &a
	}
	p := New(opts)
	ctx := context.Background()
	emit := func(l string) { t.Log(l) }
	if err := p.Install(ctx, emit); err != nil {
		t.Fatal(err)
	}
	if err := p.InstallEngine(ctx, m.Engine, emit); err != nil {
		t.Fatal(err)
	}
	e := platform.Entry{Package: kittenASRPackage}
	if !p.Create(ctx, e, emit) {
		t.Fatal("create failed")
	}
	out, err := p.Run(ctx, Request{Package: kittenASRPackage, Audio: audio})
	if err != nil {
		t.Fatal(err)
	}
	t.Logf("text: %s", out.Text)
	t.Logf("labels: %+v, %.1f s of audio, run %.1f s, peak %.0f MB", out.Labels, out.Seconds, out.RunSeconds, out.PeakMemMB)
	if want := os.Getenv("ONNX_REAL_WANT"); want != "" && !strings.Contains(out.Text, want) {
		t.Errorf("the text has no %q", want)
	}
	if !strings.Contains(out.Text, "[Accent=") || len(out.Labels) == 0 {
		t.Errorf("no accent tag came through: %q %+v", out.Text, out.Labels)
	}
}
