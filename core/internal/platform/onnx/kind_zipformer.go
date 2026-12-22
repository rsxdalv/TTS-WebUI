package onnx

import (
	"errors"
	"path"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// zipformer: the offline Zipformer models of asr-models, in two ways of loading.
// A transducer has encoder, decoder and joiner (--encoder --decoder --joiner);
// a CTC one a single model file (--zipformer-ctc-model). Both need tokens.txt.
// The int8 build is used when there is one. The icefall wenetspeech archives keep
// their files in exp/ and data/lang_char/, so those folders are looked in too.
// Streaming Zipformers are the "streaming" unit's: IsStreaming keeps them out.
const roleZipCTC = RoleModel

var zipformerDirs = []string{"", "exp", "data/lang_char"}

func isZipformer(e modelcatalog.Entry) bool {
	return strings.Contains(strings.ToLower(e.Name), "zipformer") && !IsStreaming(e.Name)
}

// findZipformerFile is FindFile in the archive's top folder, then in the folders
// the icefall archives use. It returns the path relative to dir.
func findZipformerFile(dir, pattern string, preferInt8 bool) (string, error) {
	var firstErr error
	for _, sub := range zipformerDirs {
		f, err := FindFile(dir+"/"+sub, pattern, preferInt8)
		if err == nil {
			return path.Join(sub, f), nil
		}
		if firstErr == nil || strings.Contains(err.Error(), "several") {
			firstErr = err
		}
	}
	return "", firstErr
}

func init() {
	Register(Kind{
		Name:       "zipformer",
		Shape:      ShapeTranscribe,
		Releases:   []string{"asr-models"},
		Match:      isZipformer,
		Refuse:     refuseFP16Zipformer,
		Program:    "sherpa-onnx-offline",
		InputRate:  16000,
		Mono:       true,
		MaxSeconds: 60,
		Discover: func(dir string) (Layout, error) {
			l := Layout{}
			tokens, err := findZipformerFile(dir, "tokens.txt", false)
			if err != nil {
				return nil, err
			}
			l[RoleTokens] = tokens
			if _, err := findZipformerFile(dir, "*encoder*.onnx", true); err != nil {
				if strings.Contains(err.Error(), "several") {
					return nil, err
				}
				// no encoder: a CTC model, one file
				m, err := findZipformerFile(dir, "model*.onnx", true)
				if err != nil {
					return nil, errors.New("the model archive has neither encoder, decoder and joiner nor a model file")
				}
				l[roleZipCTC] = m
				return l, nil
			}
			for role, pattern := range map[string]string{RoleEncoder: "*encoder*.onnx", RoleDecoder: "*decoder*.onnx", RoleJoiner: "*joiner*.onnx"} {
				f, err := findZipformerFile(dir, pattern, true)
				if err != nil {
					return nil, err
				}
				l[role] = f
			}
			return l, nil
		},
		Args: func(dir string, l Layout) []string {
			tokens := "--tokens=" + l.Path(dir, RoleTokens)
			if l[roleZipCTC] != "" {
				return []string{"--zipformer-ctc-model=" + l.Path(dir, roleZipCTC), tokens}
			}
			return []string{
				"--encoder=" + l.Path(dir, RoleEncoder),
				"--decoder=" + l.Path(dir, RoleDecoder),
				"--joiner=" + l.Path(dir, RoleJoiner),
				tokens,
			}
		},
		RunArgs: func(_ Layout, in RunInput) []string { return []string{in.Wav} },
		Parse:   func(output []string, _ RunInput) (Result, error) { return ParseASR(output) },
	})
}
