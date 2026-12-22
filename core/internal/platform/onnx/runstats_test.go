package onnx

import (
	"context"
	"runtime"
	"testing"
)

// A run reports how long the program ran and, on Linux, its peak memory.
func TestRunStatsReportTimeAndMemory(t *testing.T) {
	p, _, m := installFake(t, "asr-models", "silero_vad.onnx", []byte("model"))
	t.Setenv("ONNX_FAKE_OUTPUT", "VadModelConfig(...)\n0.486 -- 3.296\nSaved to x")
	out, err := p.Run(context.Background(), Request{Package: m.Package, Audio: fakeWav()})
	if err != nil {
		t.Fatal(err)
	}
	if out.RunSeconds <= 0 {
		t.Fatalf("run seconds: %v", out.RunSeconds)
	}
	if runtime.GOOS == "linux" && out.PeakMemMB <= 0 {
		t.Fatalf("peak memory on Linux: %v", out.PeakMemMB)
	}
	if runtime.GOOS == "windows" && out.PeakMemMB != 0 {
		t.Fatalf("Windows reports no memory: %v", out.PeakMemMB)
	}
}
