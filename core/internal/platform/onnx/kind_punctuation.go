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

// parsePunctuation reads what both programs print: the label "Output text: " on
// stderr and the text on stdout. Windows gives them as one line; on Linux the text
// comes out first, on the line before the label.
func parsePunctuation(output []string, _ RunInput) (Result, error) {
	for i := len(output) - 1; i >= 0; i-- {
		_, after, ok := strings.Cut(output[i], "Output text:")
		if !ok {
			continue
		}
		text := strings.TrimSpace(after)
		if text == "" && i > 0 && !strings.HasPrefix(output[i-1], "Input text:") {
			text = strings.TrimSpace(output[i-1])
		}
		if text == "" && i+1 < len(output) {
			text = strings.TrimSpace(output[i+1])
		}
		if text != "" {
			return Result{Text: text}, nil
		}
	}
	return Result{}, errors.New("the runtime printed no text")
}
