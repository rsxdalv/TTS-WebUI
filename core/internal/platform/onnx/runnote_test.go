package onnx

import (
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

func TestHFRunNote(t *testing.T) {
	for _, c := range []struct {
		kind string
		tags []string
		want string
	}{
		{"transformers.js", nil, "Transformers.js"},
		{"transformers", []string{"onnxruntime-genai"}, "needs onnxruntime-genai"},
		{"nemo", nil, "the nemo library"},
		{"sherpa-onnx", nil, "not from Hugging Face"},
		{"", nil, "names no library"},
		{"onnx", nil, "names no library"},
	} {
		e := modelcatalog.Entry{Origin: "huggingface", Kind: c.kind, Tags: c.tags}
		if got := hfRunNote(&e); !strings.Contains(got, c.want) {
			t.Errorf("%q %v: %q, want %q in it", c.kind, c.tags, got, c.want)
		}
	}
}
