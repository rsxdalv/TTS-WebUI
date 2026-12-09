package onnx

import (
	"fmt"
	"path/filepath"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// Supertonic TTS (release tts-models). Both versions are loaded the same way
// from the same nine files; they differ in the languages they were trained for,
// and Languages is a list per kind, so each version is its own kind:
//
//	supertonic    2026-03-06, Supertonic 2: en ko es pt fr
//	supertonic-3  2026-05-11, Supertonic 3: 31 languages (runtime help, model card)
//
// Both have 10 voices (the runtime prints "Number of speakers: 10"). The runtime
// does not refuse a code outside the list (v2 spoke "de" without an error), so the
// lists are what the model card promises, not what the runtime checks. With no
// language the runtime makes speech anyway; the page should send one.
var (
	supertonic2Languages = []string{"en", "ko", "es", "pt", "fr"}
	supertonic3Languages = []string{"en", "ko", "ja", "ar", "bg", "cs", "da", "de", "el", "es", "et", "fi", "fr", "hi", "hr", "hu", "id", "it", "lt", "lv", "nl", "pl", "pt", "ro", "ru", "sk", "sl", "sv", "tr", "uk", "vi"}
)

const (
	roleSupDuration  = "DurationPredictor"
	roleSupEncoder   = "TextEncoder"
	roleSupEstimator = "VectorEstimator"
	roleSupVocoder   = "Vocoder"
	roleSupJSON      = "TTSJSON"
	roleSupIndexer   = "UnicodeIndexer"
	roleSupVoice     = "VoiceStyle"
)

func isSupertonic3(e modelcatalog.Entry) bool { return strings.Contains(e.Name, "supertonic-3") }

func init() {
	for _, v := range []struct {
		name  string
		match func(modelcatalog.Entry) bool
		langs []string
	}{
		{"supertonic", func(e modelcatalog.Entry) bool { return strings.Contains(e.Name, "supertonic") && !isSupertonic3(e) }, supertonic2Languages},
		{"supertonic-3", isSupertonic3, supertonic3Languages},
	} {
		Register(Kind{
			Name:         v.name,
			Shape:        ShapeSpeech,
			Releases:     []string{"tts-models"},
			Match:        v.match,
			Program:      "sherpa-onnx-offline-tts",
			Voices:       10,
			Languages:    v.langs,
			LanguageFlag: "--lang",
			Discover: func(dir string) (Layout, error) {
				l := Layout{}
				for role, pattern := range map[string]string{
					roleSupDuration:  "duration_predictor*.onnx",
					roleSupEncoder:   "text_encoder*.onnx",
					roleSupEstimator: "vector_estimator*.onnx",
					roleSupVocoder:   "vocoder*.onnx",
				} {
					f, err := FindFile(dir, pattern, true)
					if err != nil {
						return nil, err
					}
					l[role] = f
				}
				if err := needFiles(dir, "tts.json", "unicode_indexer.bin", "voice.bin"); err != nil {
					return nil, err
				}
				l[roleSupJSON], l[roleSupIndexer], l[roleSupVoice] = "tts.json", "unicode_indexer.bin", "voice.bin"
				return l, nil
			},
			Args: func(dir string, l Layout) []string {
				return []string{
					"--supertonic-duration-predictor=" + l.Path(dir, roleSupDuration),
					"--supertonic-text-encoder=" + l.Path(dir, roleSupEncoder),
					"--supertonic-vector-estimator=" + l.Path(dir, roleSupEstimator),
					"--supertonic-vocoder=" + l.Path(dir, roleSupVocoder),
					"--supertonic-tts-json=" + l.Path(dir, roleSupJSON),
					"--supertonic-unicode-indexer=" + l.Path(dir, roleSupIndexer),
					"--supertonic-voice-style=" + l.Path(dir, roleSupVoice),
				}
			},
			// --speed is a speed (larger = faster), not a length scale, so the
			// default SpeedFlag, which sends 1/speed, does not fit.
			RunArgs: func(_ Layout, in RunInput) []string {
				a := []string{fmt.Sprintf("--sid=%d", in.Voice), fmt.Sprintf("--speed=%g", in.Speed)}
				if in.Language != "" {
					a = append(a, "--lang="+in.Language)
				}
				return append(a, "--output-filename="+filepath.Join(in.OutDir, "out.wav"), in.Text)
			},
		})
	}
}
