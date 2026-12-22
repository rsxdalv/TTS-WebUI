package onnx

import (
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// The fp16 builds of the speech recognizers, tried one per way of loading on
// runtime v1.13.8 (Linux x64, CPU):
//
//	streaming transducer (streaming-zipformer-multi-zh-hans-fp16)      runs
//	streaming zipformer2 CTC (streaming-zipformer-ctc-multi-zh-hans)   runs
//	funasr-nano (llm.fp16.onnx next to int8 encoder and embedding)     runs
//	offline zipformer CTC (zipformer-ctc-small-zh, zipformer-ctc-zh)   segmentation fault
//
// Not run, over the 1 GB limit: FireRed large fp16, Parakeet TDT 0.6b v2 fp16, the
// two streaming zipformer xlarge fp16. The streaming ones need no refusal (the
// size limit already keeps xlarge out); the other two keep one.

func isFP16Asr(e modelcatalog.Entry) bool {
	return strings.Contains(strings.ToLower(e.Name), "-fp16")
}

// refuseFP16Zipformer: the offline zipformer CTC fp16 models crash the program while it
// creates the recognizer, whatever their size.
func refuseFP16Zipformer(e modelcatalog.Entry) string {
	if isFP16Asr(e) {
		return "this fp16 model crashes sherpa-onnx " + RuntimeVersion + " (segmentation fault when the recognizer is created)"
	}
	return ""
}

// refuseFP16Nemo: the only fp16 NeMo model (Parakeet TDT 0.6b v2, 1.1 GB) is over the
// size limit and was not run.
func refuseFP16Nemo(e modelcatalog.Entry) string {
	if strings.Contains(e.Name, "nemo-haas-ja") {
		return "this model needs a newer sherpa-onnx than v1.13.8: it fails to load with vocab_size != output_size (its Kimi Delta Attention TDT decoder; coverage unit, round 2)"
	}
	if isFP16Asr(e) {
		return "this fp16 model was not tried: it is over 1 GB and nobody has run it yet"
	}
	return ""
}

// refuseFP16FireRed: FireRed large fp16 (2 GB) is over the size limit and was not run.
func refuseFP16FireRed(e modelcatalog.Entry) string {
	if isFP16Asr(e) {
		return "this fp16 model was not tried: it is over 1 GB and nobody has run it yet"
	}
	return ""
}
