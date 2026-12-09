package onnx

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// isWenetName: the WeNet CTC archives, old (sherpa-onnx-zh-wenet-aishell,
// sherpa-onnx-en-wenet-gigaspeech) and new (sherpa-onnx-wenetspeech-*). The
// icefall zipformer-wenetspeech ones are zipformer models, not these.
func isWenetName(name string) bool {
	n := strings.ToLower(name)
	return !IsStreaming(n) && !strings.Contains(n, "zipformer") &&
		(strings.HasPrefix(n, "sherpa-onnx-wenet") || strings.Contains(n, "-wenet-"))
}

// wenet: archives hold tokens.txt and the model as model.onnx and, in most, also
// model.int8.onnx. The old archives also carry model-streaming(.int8).onnx, which
// is for the online program: the offline one takes only model(.int8).onnx.
func init() {
	Register(Kind{
		Name:       "wenet",
		Shape:      ShapeTranscribe,
		Releases:   []string{"asr-models"},
		Match:      func(e modelcatalog.Entry) bool { return isWenetName(e.Name) },
		Program:    "sherpa-onnx-offline",
		InputRate:  16000,
		Mono:       true,
		MaxSeconds: 60,
		Discover: func(dir string) (Layout, error) {
			model := ""
			for _, n := range []string{"model.int8.onnx", "model.onnx"} {
				if _, err := os.Stat(filepath.Join(dir, n)); err == nil {
					model = n
					break
				}
			}
			if model == "" {
				return nil, fmt.Errorf("the model archive has no model.onnx or model.int8.onnx")
			}
			if err := needFiles(dir, "tokens.txt"); err != nil {
				return nil, err
			}
			return Layout{RoleModel: model, RoleTokens: "tokens.txt"}, nil
		},
		Args: func(dir string, l Layout) []string {
			return []string{
				"--wenet-ctc-model=" + l.Path(dir, RoleModel),
				"--tokens=" + l.Path(dir, RoleTokens),
			}
		},
		RunArgs: func(_ Layout, in RunInput) []string { return []string{in.Wav} },
		Parse:   func(output []string, _ RunInput) (Result, error) { return ParseASR(output) },
	})
}
