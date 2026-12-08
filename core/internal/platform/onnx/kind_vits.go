package onnx

import (
	"os"
	"path/filepath"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// vits: Piper voices (the family run so far). Their archives hold <voice>.onnx,
// tokens.txt and espeak-ng-data. The other VITS collections (coqui, mimic3, mms,
// melo) are not matched yet.
func init() {
	Register(Kind{
		Name:     "vits",
		Shape:    ShapeSpeech,
		Releases: []string{"tts-models"},
		Match:    func(e modelcatalog.Entry) bool { return e.Kind == "vits" && e.Family == "piper" },
		Refuse:   refuseFP16,
		Program:  "sherpa-onnx-offline-tts",

		SpeedFlag: "--vits-length-scale",
		Discover: func(dir string) (Layout, error) {
			l, err := discoverCommon(dir)
			if err != nil {
				return nil, err
			}
			if _, err := os.Stat(filepath.Join(dir, "lexicon.txt")); err == nil {
				l[RoleLexicon] = "lexicon.txt"
			}
			return l, nil
		},
		Args: func(dir string, l Layout) []string {
			a := []string{"--vits-model=" + filepath.Join(dir, l[RoleModel]), "--vits-tokens=" + filepath.Join(dir, l[RoleTokens])}
			if l[RoleDataDir] != "" {
				a = append(a, "--vits-data-dir="+filepath.Join(dir, l[RoleDataDir]))
			}
			if l[RoleLexicon] != "" {
				a = append(a, "--vits-lexicon="+filepath.Join(dir, l[RoleLexicon]))
			}
			return a
		},
	})
}
