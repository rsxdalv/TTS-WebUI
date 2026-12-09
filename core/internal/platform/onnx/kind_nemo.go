package onnx

import (
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// nemo: NVIDIA NeMo recognizers (Parakeet, FastConformer, Citrinet, GigaAM, Shenava,
// Canary, and the hybrid models). The offline ones come in three ways of loading,
// told apart by the files in the archive:
//
//	model[.int8].onnx + tokens.txt                 CTC          --nemo-ctc-model
//	encoder + decoder + joiner + tokens.txt        transducer   --encoder --decoder --joiner --model-type=nemo_transducer
//	encoder + decoder + tokens.txt (no joiner)     Canary       --canary-encoder --canary-decoder
//
// The streaming ones (nemo-streaming-*, nemotron-*, *-streaming-*) belong to the
// streaming unit. The int8 build is used when an archive has both.
func init() {
	Register(Kind{
		Name:     "nemo",
		Shape:    ShapeTranscribe,
		Releases: []string{"asr-models"},
		Match: func(e modelcatalog.Entry) bool {
			return strings.HasPrefix(e.Kind, "nemo-") && !IsStreaming(e.Name)
		},
		Refuse:    refuseFP16Nemo,
		Program:   "sherpa-onnx-offline",
		InputRate: 16000,
		Mono:      true,
		// canary: source and target language (en, de, es, fr; empty = en)
		Options: []string{"language", "target_language"},
		Discover: func(dir string) (Layout, error) {
			l := Layout{}
			tokens, err := FindFile(dir, "tokens.txt", true)
			if err != nil {
				return nil, err
			}
			l[RoleTokens] = tokens
			if f, err := FindFile(dir, "model*.onnx", true); err == nil {
				l[RoleModel] = f
				return l, nil
			}
			for role, pattern := range map[string]string{RoleEncoder: "encoder*.onnx", RoleDecoder: "decoder*.onnx"} {
				f, err := FindFile(dir, pattern, true)
				if err != nil {
					return nil, err
				}
				l[role] = f
			}
			if f, err := FindFile(dir, "joiner*.onnx", true); err == nil {
				l[RoleJoiner] = f // a transducer; without a joiner it is Canary
			}
			return l, nil
		},
		Args: func(dir string, l Layout) []string {
			tokens := "--tokens=" + l.Path(dir, RoleTokens)
			switch {
			case l[RoleModel] != "":
				return []string{"--nemo-ctc-model=" + l.Path(dir, RoleModel), tokens}
			case l[RoleJoiner] != "":
				return []string{
					"--encoder=" + l.Path(dir, RoleEncoder),
					"--decoder=" + l.Path(dir, RoleDecoder),
					"--joiner=" + l.Path(dir, RoleJoiner),
					"--model-type=nemo_transducer",
					tokens,
				}
			}
			return []string{
				"--canary-encoder=" + l.Path(dir, RoleEncoder),
				"--canary-decoder=" + l.Path(dir, RoleDecoder),
				tokens,
			}
		},
		RunArgs: func(l Layout, in RunInput) []string {
			var a []string
			if l[RoleModel] == "" && l[RoleJoiner] == "" { // canary
				if v := in.Options["language"]; v != "" {
					a = append(a, "--canary-src-lang="+v)
				}
				if v := in.Options["target_language"]; v != "" {
					a = append(a, "--canary-tgt-lang="+v)
				}
			}
			return append(a, in.Wav)
		},
		Parse: func(output []string, _ RunInput) (Result, error) { return ParseASR(output) },
	})
}
