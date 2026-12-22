package onnx

import (
	"slices"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// hfRunNote says why a Hugging Face repo cannot run here, as far as the model
// list tells: the library the repo names (Kind), or an onnxruntime-genai tag.
func hfRunNote(e *modelcatalog.Entry) string {
	lib := strings.ToLower(e.Kind)
	genai := func(s string) bool { return s == "onnxruntime-genai" || s == "onnxruntime_genai" }
	switch {
	case genai(lib) || slices.ContainsFunc(e.Tags, genai):
		return "needs onnxruntime-genai, which this app has no engine for"
	case lib == "transformers.js":
		return "made for Transformers.js (JavaScript), which this app has no engine for"
	case lib == "sherpa-onnx":
		return "this app installs sherpa-onnx models from the project's releases, not from Hugging Face repos"
	case lib == "" || lib == "onnx":
		return "the repo names no library, and this app has no engine for Hugging Face repos"
	}
	return "made for the " + e.Kind + " library, which this app has no engine for"
}
