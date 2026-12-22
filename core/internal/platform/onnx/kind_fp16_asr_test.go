package onnx

import (
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// The 11 fp16 speech recognizers of the catalog: which kind takes them and whether
// the app offers them. Over the 1 GB limit the size check decides, not the kind.
func TestFP16AsrOffers(t *testing.T) {
	want := map[string]struct {
		kind     string
		runnable bool
	}{
		"sherpa-onnx-streaming-zipformer-multi-zh-hans-fp16-2023-12-13.tar.bz2":     {"streaming", true},
		"sherpa-onnx-streaming-zipformer-ctc-multi-zh-hans-fp16-2023-12-13.tar.bz2": {"streaming", true},
		"sherpa-onnx-streaming-zipformer-zh-fp16-2025-06-30.tar.bz2":                {"streaming", true},
		"sherpa-onnx-streaming-zipformer-ctc-zh-fp16-2025-06-30.tar.bz2":            {"streaming", true},
		"sherpa-onnx-streaming-zipformer-zh-xlarge-fp16-2025-06-30.tar.bz2":         {"streaming", true}, // 1.3 GB, under the 2 GiB limit; not run itself
		"sherpa-onnx-streaming-zipformer-ctc-zh-xlarge-fp16-2025-06-30.tar.bz2":     {"streaming", true}, // 1.3 GB, under the 2 GiB limit; not run itself
		"sherpa-onnx-funasr-nano-fp16-2025-12-30.tar.bz2":                           {"asr-funasr-nano", true},
		"sherpa-onnx-zipformer-ctc-small-zh-fp16-2025-07-16.tar.bz2":                {"zipformer", false},   // crashes
		"sherpa-onnx-zipformer-ctc-zh-fp16-2025-07-03.tar.bz2":                      {"zipformer", false},   // crashes
		"sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-fp16.tar.bz2":                        {"nemo", false},        // 1.1 GB
		"sherpa-onnx-fire-red-asr-large-zh_en-fp16-2025-02-16.tar.bz2":              {"asr-firered", false}, // 2 GB
	}
	runnable := 0
	assets, _, _ := modelcatalog.SnapshotAssets("asr-models")
	sizes := map[string]int64{}
	for _, a := range assets {
		sizes[a.Name] = a.Size
	}
	for _, e := range snapshotEntries(t) {
		if e.Release != "asr-models" || !strings.Contains(e.Name, "-fp16") {
			continue
		}
		e.Size, e.Origin = sizes[e.Name], "sherpa-onnx"
		w, ok := want[e.Name]
		if !ok {
			t.Errorf("unexpected fp16 asr model %s", e.Name)
			continue
		}
		k, found := kindFor(e)
		if !found || k.Name != w.kind {
			t.Errorf("%s: kind %q, want %q", e.Name, k.Name, w.kind)
		}
		Annotate(&e) // the size limit is applied here
		if e.Runnable != w.runnable {
			t.Errorf("%s: runnable %v (%s), want %v", e.Name, e.Runnable, e.RunNote, w.runnable)
		}
		if !e.Runnable && e.RunNote == "" {
			t.Errorf("%s: refused without a reason", e.Name)
		}
		if e.Runnable {
			runnable++
		}
		delete(want, e.Name)
	}
	if len(want) != 0 {
		t.Errorf("not in the catalog: %v", want)
	}
	t.Logf("fp16 asr: 11 matched, %d offered as runnable", runnable)
}

func TestFP16AsrReasons(t *testing.T) {
	z := modelcatalog.NewEntry("asr-models", "sherpa-onnx-zipformer-ctc-small-zh-fp16-2025-07-16.tar.bz2")
	if r := refuseFP16Zipformer(z); !strings.Contains(r, "segmentation fault") {
		t.Errorf("zipformer reason: %q", r)
	}
	if refuseFP16Zipformer(modelcatalog.NewEntry("asr-models", "sherpa-onnx-zipformer-vi-30M-int8-2026-02-09.tar.bz2")) != "" {
		t.Error("an int8 zipformer is not refused")
	}
}

// coverage unit, round 2: Haas-ja does not load on v1.13.8, so it is not offered.
func TestNemoHaasJaIsRefused(t *testing.T) {
	e := modelcatalog.NewEntry("asr-models", "sherpa-onnx-nemo-haas-ja-v1.0-int8.tar.bz2")
	e.Origin = "sherpa-onnx"
	k, ok := kindFor(e)
	if !ok || k.Name != "nemo" {
		t.Fatalf("kind %q", k.Name)
	}
	Annotate(&e)
	if e.Runnable || !strings.Contains(e.RunNote, "newer sherpa-onnx") {
		t.Fatalf("runnable %v: %q", e.Runnable, e.RunNote)
	}
}
