package onnx

import (
	"path/filepath"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// separation: vocals / accompaniment with UVR (a bare .onnx) or Spleeter 2 stems
// (an archive with one vocals and one accompaniment file, fp16, int8 or plain).
// Stereo is kept: the input is not mixed down. Both outputs are written into
// OutDir, vocals first. Spleeter fails on a mono clip ("Invalid channel 1"); the
// platform does not upmix, so it needs a stereo input. UVR takes either.
func init() {
	Register(Kind{
		Name:     "separation",
		Shape:    ShapeProcess,
		Releases: []string{"source-separation-models"},
		Match: func(e modelcatalog.Entry) bool {
			return strings.HasPrefix(e.Name, "UVR") || strings.HasPrefix(e.Name, "sherpa-onnx-spleeter-")
		},
		Program: "sherpa-onnx-offline-source-separation",
		Discover: func(dir string) (Layout, error) {
			if v, err := FindFile(dir, "vocals*.onnx", false); err == nil {
				a, err := FindFile(dir, "accompaniment*.onnx", false)
				if err != nil {
					return nil, err
				}
				return Layout{"SpleeterVocals": v, "SpleeterAccompaniment": a}, nil
			}
			f, err := FindFile(dir, "*.onnx", false)
			if err != nil {
				return nil, err
			}
			return Layout{"Uvr": f}, nil
		},
		Args: func(dir string, l Layout) []string {
			if l["Uvr"] != "" {
				return []string{"--uvr-model=" + l.Path(dir, "Uvr")}
			}
			return []string{
				"--spleeter-vocals=" + l.Path(dir, "SpleeterVocals"),
				"--spleeter-accompaniment=" + l.Path(dir, "SpleeterAccompaniment"),
			}
		},
		RunArgs: func(_ Layout, in RunInput) []string {
			return []string{
				"--input-wav=" + in.Wav,
				"--output-vocals-wav=" + filepath.Join(in.OutDir, "vocals.wav"),
				"--output-accompaniment-wav=" + filepath.Join(in.OutDir, "accompaniment.wav"),
			}
		},
		Parse: func(_ []string, in RunInput) (Result, error) {
			return Result{Files: []string{
				filepath.Join(in.OutDir, "vocals.wav"),
				filepath.Join(in.OutDir, "accompaniment.wav"),
			}}, nil
		},
	})
}
