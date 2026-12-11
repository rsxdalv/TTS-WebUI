package onnx

import "github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"

// hfRunNote says why a Hugging Face repo cannot run here.
func hfRunNote(_ *modelcatalog.Entry) string {
	return "a Hugging Face repo needs its own engine, which is not built yet"
}
