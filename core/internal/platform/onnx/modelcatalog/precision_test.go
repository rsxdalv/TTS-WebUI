package modelcatalog

import "testing"

func TestMarkPrecision(t *testing.T) {
	for _, c := range []struct{ name, read, want string }{
		{"sherpa-onnx-whisper-tiny.tar.bz2", "", ""},
		{"sherpa-onnx-zipformer-en-int8.tar.bz2", "int8", "int8"},
		{"silero_vad.int8.onnx", "", "int8"},
		{"sherpa-onnx-moonshine-tiny-en-quantized-2026-02-27.tar.bz2", "", "quantized"},
		{"mewse/parakeet-tdt_ctc-110m-onnx-int4", "", "int4"},
		{"adventists-ai/Sophon-Realtime-v2-29B-4bit", "", "int4"},
		{"Tonic/detectonic-0.1.0-KTA-esp32s31-float32", "", "fp32"},
		{"someone/model-uint8", "int8", "uint8"},
		{"ronbakker/chatterbox-nano-int4-int8-onnx", "int8", "int8"},
		{"someone/model-quantized-int4", "", "int4"},
		// not a word of its own: what the source read stays
		{"someone/modelq8x", "q8", "q8"},
		{"someone/seq4seq", "", ""},
	} {
		e := Entry{Name: c.name, Precision: c.read}
		markPrecision(&e)
		if e.Precision != c.want {
			t.Errorf("%s (read %q) = %q, want %q", c.name, c.read, e.Precision, c.want)
		}
	}
}

func TestMatchAndCountPrecision(t *testing.T) {
	entries := []Entry{{Precision: "int8"}, {Precision: "fp16"}, {}}
	for want, n := range map[string]int{"": 3, "int8": 1, "INT8": 1, "default": 1, "q4": 0} {
		got := 0
		for _, e := range entries {
			if matchPrecision(e, want) {
				got++
			}
		}
		if got != n {
			t.Errorf("precision=%q matched %d, want %d", want, got, n)
		}
	}
	if c := countPrecisions(entries); c["int8"] != 1 || c["fp16"] != 1 || c["default"] != 1 {
		t.Errorf("counts = %v", c)
	}
}
