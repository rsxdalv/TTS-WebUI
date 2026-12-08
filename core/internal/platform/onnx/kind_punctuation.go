package onnx

import (
	"errors"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// punctuation: two kinds of one unit. The CT transformer (Chinese and English)
// runs on sherpa-onnx-offline-punctuation, the English CNN-BiLSTM on
// sherpa-onnx-online-punctuation. Seen with the int8 CT transformer: some
// English input loses its last words.
func init() {
	releases := []string{"punctuation-models"}
	Register(Kind{
		Name:     "punctuation",
		Shape:    ShapePunctuate,
		Releases: releases,
		Match:    func(e modelcatalog.Entry) bool { return strings.Contains(e.Name, "punct-ct-transformer") },
		Program:  "sherpa-onnx-offline-punctuation",
		Discover: func(dir string) (Layout, error) {
			f, err := FindFile(dir, "*.onnx", true)
			if err != nil {
				return nil, err
			}
			return Layout{RoleModel: f}, nil
		},
		Args: func(dir string, l Layout) []string {
			return []string{"--ct-transformer=" + l.Path(dir, RoleModel)}
		},
		RunArgs: func(_ Layout, in RunInput) []string { return []string{in.Text} },
		Parse:   parsePunctuation,
	})
	Register(Kind{
		Name:     "punctuation-online",
		Shape:    ShapePunctuate,
		Releases: releases,
		Match:    func(e modelcatalog.Entry) bool { return strings.Contains(e.Name, "online-punct") },
		Program:  "sherpa-onnx-online-punctuation",
		Discover: func(dir string) (Layout, error) {
			f, err := FindFile(dir, "*.onnx", true)
			if err != nil {
				return nil, err
			}
			if err := needFiles(dir, "bpe.vocab"); err != nil {
				return nil, err
			}
			return Layout{RoleModel: f, "BpeVocab": "bpe.vocab"}, nil
		},
		Args: func(dir string, l Layout) []string {
			return []string{"--cnn-bilstm=" + l.Path(dir, RoleModel), "--bpe-vocab=" + l.Path(dir, "BpeVocab")}
		},
		RunArgs: func(_ Layout, in RunInput) []string { return []string{in.Text} },
		Parse:   parsePunctuation,
	})
}

// parsePunctuation takes the "Output text: ..." line both programs print.
func parsePunctuation(output []string, _ RunInput) (Result, error) {
	for i := len(output) - 1; i >= 0; i-- {
		if _, after, ok := strings.Cut(output[i], "Output text:"); ok {
			return Result{Text: strings.TrimSpace(after)}, nil
		}
	}
	return Result{}, errors.New("the runtime printed no text")
}
