package onnx

import (
	"path/filepath"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// enhancement: noise removal with GTCRN or DPDFNet, bare .onnx files. The other
// assets of the release (voxlock) are not denoisers and are not matched.
func init() {
	Register(Kind{
		Name:     "enhancement",
		Shape:    ShapeProcess,
		Releases: []string{"speech-enhancement-models"},
		Match: func(e modelcatalog.Entry) bool {
			return strings.HasPrefix(e.Name, "gtcrn") || strings.HasPrefix(e.Name, "dpdfnet")
		},
		Program: "sherpa-onnx-offline-denoiser",
		Mono:    true,
		Discover: func(dir string) (Layout, error) {
			f, err := FindFile(dir, "*.onnx", false)
			if err != nil {
				return nil, err
			}
			if strings.HasPrefix(f, "dpdfnet") {
				return Layout{"Dpdfnet": f}, nil
			}
			return Layout{"Gtcrn": f}, nil
		},
		Args: func(dir string, l Layout) []string {
			if l["Dpdfnet"] != "" {
				return []string{"--speech-denoiser-dpdfnet-model=" + l.Path(dir, "Dpdfnet")}
			}
			return []string{"--speech-denoiser-gtcrn-model=" + l.Path(dir, "Gtcrn")}
		},
		RunArgs: func(_ Layout, in RunInput) []string {
			return []string{"--input-wav=" + in.Wav, "--output-wav=" + filepath.Join(in.OutDir, "enhanced.wav")}
		},
	})
}
