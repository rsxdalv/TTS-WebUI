package onnx

import (
	"path/filepath"
	"regexp"
	"strconv"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

var vadSegmentRe = regexp.MustCompile(`^(\d+(?:\.\d+)?) -- (\d+(?:\.\d+)?)$`)

// refuseFireRedVad: FireRedVAD has its own option (--fire-red-vad-model), which no
// released sherpa-onnx has; passed as a Silero model it would not load.
func refuseFireRedVad(e modelcatalog.Entry) string {
	if strings.Contains(e.Name, "fire_red") {
		return "FireRedVAD needs a newer sherpa-onnx than " + runtimeV204 + ": support is not in a release yet"
	}
	return ""
}

// vad: voice activity detection with Silero or TEN. The assets are bare .onnx
// files in the asr-models release; the program prints one "start -- end" line per
// stretch of speech.
func init() {
	Register(Kind{
		Name:        "vad",
		Shape:       ShapeAnalyze,
		Releases:    []string{"asr-models"},
		Match:       func(e modelcatalog.Entry) bool { return e.Task == modelcatalog.TaskVAD },
		Refuse:      refuseFireRedVad,
		Program:     "sherpa-onnx-vad",
		ThreadsFlag: "--vad-num-threads",
		InputRate:   16000,
		Mono:        true,
		Discover: func(dir string) (Layout, error) {
			f, err := FindFile(dir, "*.onnx", false)
			if err != nil {
				return nil, err
			}
			if strings.HasPrefix(f, "ten") {
				return Layout{"Ten": f}, nil
			}
			return Layout{"Silero": f}, nil
		},
		Args: func(dir string, l Layout) []string {
			if l["Ten"] != "" {
				return []string{"--ten-vad-model=" + l.Path(dir, "Ten")}
			}
			return []string{"--silero-vad-model=" + l.Path(dir, "Silero")}
		},
		RunArgs: func(_ Layout, in RunInput) []string {
			// the program also writes the speech with the silences cut out
			return []string{in.Wav, filepath.Join(in.OutDir, "speech.wav")}
		},
		Parse: func(output []string, _ RunInput) (Result, error) {
			var r Result
			for _, line := range output {
				m := vadSegmentRe.FindStringSubmatch(strings.TrimSpace(line))
				if m == nil {
					continue
				}
				start, _ := strconv.ParseFloat(m[1], 64)
				end, _ := strconv.ParseFloat(m[2], 64)
				r.Segments = append(r.Segments, Segment{Start: start, End: end, Label: "speech"})
			}
			return r, nil // no segments = no speech found
		},
	})
}
