package onnx

import (
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// sense-voice: SenseVoice (zh, en, ja, ko, yue) and the two "funasr-nano"
// archives, which hold the same files: model.onnx (or model.int8.onnx) and
// tokens.txt. A clip is cut by the runtime itself, so no length limit is set.
func init() {
	Register(Kind{
		Name:      "sense-voice",
		Shape:     ShapeTranscribe,
		Releases:  []string{"asr-models"},
		Match:     func(e modelcatalog.Entry) bool { return strings.HasPrefix(e.Name, "sherpa-onnx-sense-voice-") },
		Program:   "sherpa-onnx-offline",
		InputRate: 16000,
		Mono:      true,
		// language: auto, zh, en, ja, ko, yue; itn: "true" writes numbers and
		// punctuation as text normalised (inverse text normalization).
		Options: []string{"language", "itn"},
		Discover: func(dir string) (Layout, error) {
			l := Layout{}
			for role, pattern := range map[string]string{RoleModel: "model*.onnx", RoleTokens: "tokens.txt"} {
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
				"--sense-voice-model=" + l.Path(dir, RoleModel),
				"--tokens=" + l.Path(dir, RoleTokens),
			}
		},
		RunArgs: func(_ Layout, in RunInput) []string {
			var a []string
			if v := in.Options["language"]; v != "" {
				a = append(a, "--sense-voice-language="+v)
			}
			if v := in.Options["itn"]; v == "true" || v == "false" {
				a = append(a, "--sense-voice-use-itn="+v)
			}
			return append(a, in.Wav)
		},
		Parse: func(output []string, _ RunInput) (Result, error) { return ParseASR(output) },
	})
}
