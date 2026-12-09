package onnx

import (
	"path/filepath"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

const (
	roleVoxlockEnroll = "VoxlockEnroll"
	roleVoxlockChunk  = "VoxlockChunk"
)

// voxlock: target-speaker voice isolation (github.com/arbazsiddiqui/voxlock, Apache-2.0).
// It keeps one speaker's voice and removes the others, so it is not a denoiser like
// GTCRN: the program is the same, sherpa-onnx-offline-denoiser, but the options are
// not (--speech-denoiser-voxlock-enroll-model / -chunk-model). Those options exist in
// sherpa-onnx v2.0.3 and are not in v1.13.8 (its denoiser help and binaries have no
// "voxlock"), so the kind runs on v2.0.3 only.
//
// Each archive holds enroll.onnx (runs once on 3 seconds of the wanted voice) and one
// chunk model (chunk_int8.onnx or chunk.onnx, fp32). Without --speech-denoiser-voxlock-voice-sample
// the offline program takes the loudest 3 seconds in the first 15 seconds of the input as
// the voice to keep; a request cannot choose another one yet (Reference is a speech-only
// field of the registry).
func init() {
	Register(Kind{
		Name:     "voxlock",
		Shape:    ShapeProcess,
		Releases: []string{"speech-enhancement-models"},
		Match: func(e modelcatalog.Entry) bool {
			return strings.HasPrefix(e.Name, "sherpa-onnx-voxlock")
		},
		Program: "sherpa-onnx-offline-denoiser",
		Engines: []string{"v2.0.3"},
		Mono:    true,
		Discover: func(dir string) (Layout, error) {
			enroll, err := FindFile(dir, "enroll*.onnx", false)
			if err != nil {
				return nil, err
			}
			chunk, err := FindFile(dir, "chunk*.onnx", true) // the int8 build when both are there
			if err != nil {
				return nil, err
			}
			return Layout{roleVoxlockEnroll: enroll, roleVoxlockChunk: chunk}, nil
		},
		Args: func(dir string, l Layout) []string {
			return []string{
				"--speech-denoiser-voxlock-enroll-model=" + l.Path(dir, roleVoxlockEnroll),
				"--speech-denoiser-voxlock-chunk-model=" + l.Path(dir, roleVoxlockChunk),
			}
		},
		RunArgs: func(_ Layout, in RunInput) []string {
			return []string{"--input-wav=" + in.Wav, "--output-wav=" + filepath.Join(in.OutDir, "isolated.wav")}
		},
	})
}
