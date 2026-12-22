package onnx

import (
	"path"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// The GitHub releases state no license. A real source exists for part of them:
// the sherpa-onnx maintainer publishes many of the same models on Hugging Face,
// under the asset's own name, with a license tag on the model card.

// pinnedSource is the LicenseSource of a model pin.go lists.
const pinnedSource = "this app's pinned model list"

// fillLicense fills the license of an entry whose source lists none, where the
// app knows it from a real source (Entry.LicenseSource says which): a pinned
// model (pin.go), or the model card of the same name in sherpaCards. Nothing is
// inferred from a model's family or a similar name.
func fillLicense(e *modelcatalog.Entry) {
	if e.License != "" {
		return
	}
	for _, m := range models {
		if m.Archive.URL == e.URL {
			// "Apache-2.0 (model and runtime)": the id is the first word.
			if f := strings.Fields(m.License); len(f) > 0 {
				e.License, e.LicenseSource = strings.ToLower(f[0]), pinnedSource
			}
			return
		}
	}
	if e.Origin != "sherpa-onnx" {
		return
	}
	if c, ok := sherpaCards[baseName(e.Name)]; ok {
		e.License, e.LicenseSource = c.license, "https://huggingface.co/"+path.Join(c.owner, baseName(e.Name))
	}
}

type card struct{ owner, license string }

// sherpaCards: the license tag of huggingface.co/<owner>/<asset name without
// .tar.bz2 or .onnx>, for the assets of the catalog snapshot. Read on 2026-12-11
// from huggingface.co/api/models?author=csukuangfj (and csukuangfj2).
var sherpaCards = map[string]card{
	"matcha-icefall-en_US-ljspeech":                                         {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-conformer-en-2023-03-18":                                   {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-conformer-zh-2023-05-23":                                   {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-conformer-zh-stateless2-2023-05-23":                        {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-dolphin-base-ctc-multi-lang-2025-04-02":                    {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-dolphin-base-ctc-multi-lang-int8-2025-04-02":               {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-dolphin-small-ctc-multi-lang-2025-04-02":                   {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-dolphin-small-ctc-multi-lang-int8-2025-04-02":              {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-lstm-en-2023-02-17":                                        {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-lstm-zh-2023-02-20":                                        {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-medasr-ctc-en-2025-12-25":                                  {"csukuangfj", "other"},
	"sherpa-onnx-medasr-ctc-en-int8-2025-12-25":                             {"csukuangfj", "other"},
	"sherpa-onnx-nemo-ctc-en-citrinet-512":                                  {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-nemo-ctc-en-conformer-large":                               {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-nemo-ctc-en-conformer-medium":                              {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-nemo-ctc-en-conformer-small":                               {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-nemo-haas-ja-v1.0-int8":                                    {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-nemo-parakeet-tdt-0.6b-redux-int8":                         {"csukuangfj", "cc-by-4.0"},
	"sherpa-onnx-nemo-parakeet-tdt-0.6b-ultra-int8":                         {"csukuangfj", "cc-by-4.0"},
	"sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-fp16":                            {"csukuangfj", "cc-by-4.0"},
	"sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8":                            {"csukuangfj", "cc-by-4.0"},
	"sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8":                            {"csukuangfj", "cc-by-4.0"},
	"sherpa-onnx-nemo-transducer-stt_de_fastconformer_hybrid_large_pc-int8": {"csukuangfj", "cc-by-4.0"},
	"sherpa-onnx-paraformer-zh-2023-03-28":                                  {"csukuangfj", "mit"},
	"sherpa-onnx-paraformer-zh-2023-09-14":                                  {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-rumble-2-flash-2026-12-04":                                 {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-rumble-2-flash-int8-2026-12-04":                            {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-streaming-conformer-en-2023-05-09":                         {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-streaming-conformer-zh-2023-05-23":                         {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-streaming-paraformer-bilingual-zh-en":                      {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-streaming-zipformer-bilingual-zh-en-2023-02-20":            {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-streaming-zipformer-ctc-zh-2025-06-30":                     {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-streaming-zipformer-ctc-zh-fp16-2025-06-30":                {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-streaming-zipformer-ctc-zh-int8-2025-06-30":                {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-streaming-zipformer-ctc-zh-xlarge-fp16-2025-06-30":         {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-streaming-zipformer-ctc-zh-xlarge-int8-2025-06-30":         {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-streaming-zipformer-en-2023-02-21":                         {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-streaming-zipformer-en-2023-06-21":                         {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-streaming-zipformer-en-2023-06-26":                         {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-streaming-zipformer-en-20M-2023-02-17":                     {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-streaming-zipformer-small-ctc-zh-2025-04-01":               {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-streaming-zipformer-small-ctc-zh-int8-2025-04-01":          {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-streaming-zipformer-zh-14M-2023-02-23":                     {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-streaming-zipformer-zh-2025-06-30":                         {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-streaming-zipformer-zh-fp16-2025-06-30":                    {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-streaming-zipformer-zh-int8-2025-06-30":                    {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-streaming-zipformer-zh-xlarge-fp16-2025-06-30":             {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-streaming-zipformer-zh-xlarge-int8-2025-06-30":             {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-tdnn-yesno":                                                {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-w2v-bert-ctc-gl-int8-2026-11-20":                           {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-zipformer-ctc-en-2023-10-02":                               {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-zipformer-ctc-small-zh-2025-07-16":                         {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-zipformer-ctc-small-zh-fp16-2025-07-16":                    {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-zipformer-ctc-small-zh-int8-2025-07-16":                    {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-zipformer-ctc-zh-2025-07-03":                               {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-zipformer-ctc-zh-fp16-2025-07-03":                          {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-zipformer-ctc-zh-int8-2025-07-03":                          {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-zipformer-en-2023-03-30":                                   {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-zipformer-en-2023-04-01":                                   {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-zipformer-en-2023-06-26":                                   {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-zipformer-large-en-2023-06-26":                             {"csukuangfj", "apache-2.0"},
	"sherpa-onnx-zipformer-small-en-2023-06-26":                             {"csukuangfj", "apache-2.0"},
	"vits-ljs": {"csukuangfj", "apache-2.0"},
	"vits-piper-en_GB-southern_english_male-medium": {"csukuangfj", "apache-2.0"},
	"vits-vctk":        {"csukuangfj", "apache-2.0"},
	"vits-zh-aishell3": {"csukuangfj", "apache-2.0"},
}
