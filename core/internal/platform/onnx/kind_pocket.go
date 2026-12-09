package onnx

import (
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

const (
	rolePocketLmFlow          = "LmFlow"
	rolePocketLmMain          = "LmMain"
	rolePocketTextConditioner = "TextConditioner"
	rolePocketVocab           = "Vocab"
	rolePocketTokenScores     = "TokenScores"
)

// pocket: Pocket TTS, a voice-cloning model: every run needs a reference clip
// (--reference-audio) whose voice is copied; it has no speaker numbers and no
// speed option. Two assets in tts-models, the plain and the int8 build (the int8
// one has lm_flow, lm_main and decoder as *.int8.onnx, encoder and
// text_conditioner are the same files in both).
func init() {
	Register(Kind{
		Name:      "pocket",
		Shape:     ShapeSpeech,
		Releases:  []string{"tts-models"},
		Match:     func(e modelcatalog.Entry) bool { return e.Kind == "pocket-tts" },
		Program:   "sherpa-onnx-offline-tts",
		Reference: true,
		Voices:    1, // the voice is the reference clip
		Discover: func(dir string) (Layout, error) {
			l := Layout{}
			for role, pattern := range map[string]string{
				rolePocketLmFlow:          "lm_flow*.onnx",
				rolePocketLmMain:          "lm_main*.onnx",
				RoleEncoder:               "encoder*.onnx",
				RoleDecoder:               "decoder*.onnx",
				rolePocketTextConditioner: "text_conditioner*.onnx",
			} {
				f, err := FindFile(dir, pattern, true) // true: prefer the int8 build
				if err != nil {
					return nil, err
				}
				l[role] = f
			}
			l[rolePocketVocab], l[rolePocketTokenScores] = "vocab.json", "token_scores.json"
			if err := needFiles(dir, "vocab.json", "token_scores.json"); err != nil {
				return nil, err
			}
			return l, nil
		},
		Args: func(dir string, l Layout) []string {
			return []string{
				"--pocket-lm-flow=" + l.Path(dir, rolePocketLmFlow),
				"--pocket-lm-main=" + l.Path(dir, rolePocketLmMain),
				"--pocket-encoder=" + l.Path(dir, RoleEncoder),
				"--pocket-decoder=" + l.Path(dir, RoleDecoder),
				"--pocket-text-conditioner=" + l.Path(dir, rolePocketTextConditioner),
				"--pocket-vocab-json=" + l.Path(dir, rolePocketVocab),
				"--pocket-token-scores-json=" + l.Path(dir, rolePocketTokenScores),
			}
		},
	})
}
