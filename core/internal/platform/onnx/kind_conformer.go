package onnx

import (
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// conformer: the three old offline Conformer transducers of asr-models
// (sherpa-onnx-conformer-en-2023-03-18, -zh-2023-05-23, -zh-stateless2-2023-05-23).
// All three are one way of loading: encoder, decoder and joiner plus tokens.txt,
// each file in an fp32 and an int8 build side by side (the int8 one is used), given
// to sherpa-onnx-offline as --encoder --decoder --joiner --tokens. The program reads
// the decoder's context size from the model's own metadata, so the stateless2 build
// needs no extra option. The streaming Conformers ("streaming-conformer-*") are the
// "streaming" unit's: they do not start with "sherpa-onnx-conformer-".
func isConformer(e modelcatalog.Entry) bool {
	return strings.HasPrefix(e.Name, "sherpa-onnx-conformer-")
}

func init() {
	Register(Kind{
		Name:       "conformer",
		Shape:      ShapeTranscribe,
		Releases:   []string{"asr-models"},
		Match:      isConformer,
		Refuse:     refuseFP16,
		Program:    "sherpa-onnx-offline",
		InputRate:  16000,
		Mono:       true,
		MaxSeconds: 60,
		Discover: func(dir string) (Layout, error) {
			l := Layout{}
			tokens, err := FindFile(dir, "tokens.txt", false)
			if err != nil {
				return nil, err
			}
			l[RoleTokens] = tokens
			for role, pattern := range map[string]string{RoleEncoder: "encoder*.onnx", RoleDecoder: "decoder*.onnx", RoleJoiner: "joiner*.onnx"} {
				f, err := FindFile(dir, pattern, true)
				if err != nil {
					return nil, err
				}
				l[role] = f
			}
			return l, nil
		},
		Args: func(dir string, l Layout) []string {
			return []string{
				"--encoder=" + l.Path(dir, RoleEncoder),
				"--decoder=" + l.Path(dir, RoleDecoder),
				"--joiner=" + l.Path(dir, RoleJoiner),
				"--tokens=" + l.Path(dir, RoleTokens),
			}
		},
		RunArgs: func(_ Layout, in RunInput) []string { return []string{in.Wav} },
		Parse:   func(output []string, _ RunInput) (Result, error) { return ParseASR(output) },
	})
}
