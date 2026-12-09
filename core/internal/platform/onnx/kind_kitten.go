package onnx

import (
	"fmt"
	"path/filepath"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// kitten's layout for the pinned model, which predates Layout.
var kittenPinned = Layout{RoleModel: "model.int8.onnx", RoleVoices: "voices.bin", RoleTokens: "tokens.txt", RoleDataDir: "espeak-ng-data"}

// kitten: the voice count of 8 is not verified (the runtime accepted sid 0 to
// 99), voice numbers are not mapped to speaker names, and no clip has been made
// from micro or mini installed from the catalog.
func init() {
	Register(Kind{
		Name:     "kitten",
		Shape:    ShapeSpeech,
		Releases: []string{"tts-models"},
		Match:    func(e modelcatalog.Entry) bool { return e.Kind == "kitten" },
		Refuse:   refuseFP16,
		Program:  "sherpa-onnx-offline-tts",
		Voices:   8, // as the pinned nano: not verified for micro and mini

		SpeedFlag: "--kitten-length-scale",
		Discover: func(dir string) (Layout, error) {
			l, err := discoverCommon(dir)
			if err != nil {
				return nil, err
			}
			l[RoleVoices] = "voices.bin"
			if err := needFiles(dir, "voices.bin"); err != nil {
				return nil, err
			}
			if l[RoleDataDir] == "" {
				return nil, fmt.Errorf("the model archive has no espeak-ng-data")
			}
			return l, nil
		},
		Args: func(dir string, l Layout) []string {
			return []string{
				"--kitten-model=" + filepath.Join(dir, l[RoleModel]),
				"--kitten-voices=" + filepath.Join(dir, l[RoleVoices]),
				"--kitten-tokens=" + filepath.Join(dir, l[RoleTokens]),
				"--kitten-data-dir=" + filepath.Join(dir, l[RoleDataDir]),
			}
		},
	})
}

func refuseFP16(e modelcatalog.Entry) string {
	if e.Precision == "fp16" {
		return "fp16 models are not tried on the CPU runtime: use the int8 or default one"
	}
	return ""
}
