package onnx

import (
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// paraformer: offline (non-streaming) Paraformer recognizers. Archives hold
// model.onnx and model.int8.onnx (int8 is used when both are there) and
// tokens.txt; the streaming ones have an encoder and a decoder and belong to
// the streaming unit.
func init() {
	Register(Kind{
		Name:     "paraformer",
		Shape:    ShapeTranscribe,
		Releases: []string{"asr-models"},
		Match: func(e modelcatalog.Entry) bool {
			return strings.Contains(strings.ToLower(e.Name), "paraformer") && !IsStreaming(e.Name)
		},
		Program:   "sherpa-onnx-offline",
		InputRate: 16000,
		Mono:      true,
		Discover: func(dir string) (Layout, error) {
			model, err := FindFile(dir, "model*.onnx", true)
			if err != nil {
				return nil, err
			}
			tokens, err := FindFile(dir, "tokens.txt", false)
			if err != nil {
				return nil, err
			}
			return Layout{RoleModel: model, RoleTokens: tokens}, nil
		},
		Args: func(dir string, l Layout) []string {
			return []string{
				"--paraformer=" + l.Path(dir, RoleModel),
				"--tokens=" + l.Path(dir, RoleTokens),
			}
		},
		RunArgs: func(_ Layout, in RunInput) []string { return []string{in.Wav} },
		Parse:   func(output []string, _ RunInput) (Result, error) { return ParseASR(output) },
	})
}
