package onnx

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

const roleVocoder = "Vocoder"

// matcha: Matcha-TTS acoustic models (5 in tts-models). The archive holds only the
// acoustic model; the vocoder is a second asset of the vocoder-models release.
// Which one: the sherpa-onnx docs use vocos-22khz-univ for the English, Chinese
// (baker) and Persian-English models, and the zh-en README requires
// vocos-16khz-univ. The hifigan_v1/2/3 vocoders also fit (docs list them) but are
// not offered.
func init() {
	Register(Kind{
		Name:     "matcha",
		Shape:    ShapeSpeech,
		Releases: []string{"tts-models"},
		Match:    func(e modelcatalog.Entry) bool { return e.Kind == "matcha" },
		Program:  "sherpa-onnx-offline-tts",
		Needs: func(e modelcatalog.Entry) []Dependency {
			v := "vocos-22khz-univ.onnx"
			if strings.Contains(e.Name, "zh-en") {
				v = "vocos-16khz-univ.onnx"
			}
			return []Dependency{{Role: roleVocoder, Release: "vocoder-models", Name: v}}
		},
		Voices:    1, // all five are single speaker
		SpeedFlag: "--matcha-length-scale",
		Discover: func(dir string) (Layout, error) {
			l, err := discoverCommon(dir) // the one top-level .onnx, tokens.txt, espeak-ng-data if any
			if err != nil {
				return nil, err
			}
			if _, err := os.Stat(filepath.Join(dir, "lexicon.txt")); err == nil {
				l[RoleLexicon] = "lexicon.txt"
			}
			if l[RoleDataDir] == "" && l[RoleLexicon] == "" {
				return nil, fmt.Errorf("the model archive has neither espeak-ng-data nor lexicon.txt")
			}
			return l, nil
		},
		Args: func(dir string, l Layout) []string {
			a := []string{
				"--matcha-acoustic-model=" + l.Path(dir, RoleModel),
				"--matcha-vocoder=" + l.Path(dir, roleVocoder),
				"--matcha-tokens=" + l.Path(dir, RoleTokens),
			}
			if l[RoleLexicon] != "" {
				a = append(a, "--matcha-lexicon="+l.Path(dir, RoleLexicon))
			}
			if l[RoleDataDir] != "" {
				a = append(a, "--matcha-data-dir="+l.Path(dir, RoleDataDir))
			}
			// the Chinese models normalise phone numbers, dates and numbers with rule FSTs
			var fsts []string
			for _, n := range []string{"phone", "date", "number"} {
				for _, f := range []string{n + ".fst", n + "-zh.fst"} {
					if _, err := os.Stat(filepath.Join(dir, f)); err == nil {
						fsts = append(fsts, filepath.Join(dir, f))
					}
				}
			}
			if len(fsts) > 0 {
				a = append(a, "--tts-rule-fsts="+strings.Join(fsts, ","))
			}
			return a
		},
	})
}
