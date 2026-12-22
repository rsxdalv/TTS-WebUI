package onnx

import (
	"fmt"
	"path/filepath"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// RoleRuleFsts holds the text normalisation FSTs of a multi-language kokoro
// (number, date, phone), comma separated like RoleLexicon.
const RoleRuleFsts = "RuleFsts"

// kokoro: Kokoro v0.19 (English), the multi-language v1.0 and v1.1 builds and
// the Nabra Arabic model, which share the program's kokoro options. A v0.19 or
// Nabra archive is model.onnx, voices.bin, tokens.txt and espeak-ng-data. The
// multi-language ones add lexicon-*.txt and the Chinese rule FSTs, which are
// passed so English and Chinese text both work.
//
// Voices is left 0 (not known): the models differ (Nabra has 1 speaker, v0.19 has
// 11, the multi-language builds 53 and 103), so the runtime says if a voice is too high.
func init() {
	Register(Kind{
		Name:     "kokoro",
		Shape:    ShapeSpeech,
		Releases: []string{"tts-models"},
		Match: func(e modelcatalog.Entry) bool {
			return e.Kind == "kokoro" || strings.HasPrefix(e.Name, "nabra-")
		},
		Refuse:  refuseFP16,
		Program: "sherpa-onnx-offline-tts",

		SpeedFlag: "--kokoro-length-scale",
		Discover: func(dir string) (Layout, error) {
			l, err := discoverCommon(dir)
			if err != nil {
				return nil, err
			}
			if err := needFiles(dir, "voices.bin"); err != nil {
				return nil, err
			}
			l[RoleVoices] = "voices.bin"
			if l[RoleDataDir] == "" {
				return nil, fmt.Errorf("the model archive has no espeak-ng-data")
			}
			if lex := globNames(dir, "lexicon-*.txt"); len(lex) > 0 {
				l[RoleLexicon] = strings.Join(lex, ",")
			}
			if fsts := globNames(dir, "*.fst"); len(fsts) > 0 {
				l[RoleRuleFsts] = strings.Join(fsts, ",")
			}
			return l, nil
		},
		Args: func(dir string, l Layout) []string {
			a := []string{
				"--kokoro-model=" + l.Path(dir, RoleModel),
				"--kokoro-voices=" + l.Path(dir, RoleVoices),
				"--kokoro-tokens=" + l.Path(dir, RoleTokens),
				"--kokoro-data-dir=" + l.Path(dir, RoleDataDir),
			}
			if v := joinPaths(dir, l[RoleLexicon]); v != "" {
				a = append(a, "--kokoro-lexicon="+v)
			}
			if v := joinPaths(dir, l[RoleRuleFsts]); v != "" {
				a = append(a, "--tts-rule-fsts="+v)
			}
			return a
		},
	})
}

// globNames are the file names in dir matching the pattern, sorted.
func globNames(dir, pattern string) []string {
	m, _ := filepath.Glob(filepath.Join(dir, pattern))
	var out []string
	for _, p := range m {
		out = append(out, filepath.Base(p))
	}
	return out
}

// joinPaths turns a comma separated list of names in dir into full paths.
func joinPaths(dir, list string) string {
	var out []string
	for _, n := range strings.Split(list, ",") {
		if n != "" {
			out = append(out, filepath.Join(dir, n))
		}
	}
	return strings.Join(out, ",")
}
