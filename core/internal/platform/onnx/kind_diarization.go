package onnx

import (
	"regexp"
	"strconv"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// The speaker embedding model every diarization model is installed with. It is
// a second asset from another release (spelled "recongition" upstream).
const diarizationEmbedding = "3dspeaker_speech_eres2net_base_sv_zh-cn_3dspeaker_16k.onnx"

const RoleEmbedding = "Embedding"

// "0.318 -- 6.865 speaker_00"
var diarizationLineRe = regexp.MustCompile(`(\d+(?:\.\d+)?)\s+--\s+(\d+(?:\.\d+)?)\s+(speaker_\d+)\b`)

// refuseNemotronDiarization: Nemotron 3 Diarization is a streaming model of its own, not a
// pyannote segmentation; its support came after sherpa-onnx v2.0.4.
func refuseNemotronDiarization(e modelcatalog.Entry) string {
	if strings.Contains(e.Name, "nemotron") {
		return "Nemotron 3 Diarization needs a newer sherpa-onnx than " + runtimeV204 + ": support is not in a release yet"
	}
	return ""
}

// diarization: who spoke when, with a pyannote-style segmentation model (the
// speaker-segmentation-models release: pyannote 3.0 and the two Reverb builds)
// and a speaker embedding model installed beside it. Each speaker turn is a
// Segment whose Label is the speaker.
func init() {
	Register(Kind{
		Name:     "diarization",
		Shape:    ShapeAnalyze,
		Releases: []string{"speaker-segmentation-models"},
		Match: func(e modelcatalog.Entry) bool {
			return strings.Contains(e.Name, "pyannote-segmentation") || strings.Contains(e.Name, "diarization")
		},
		Refuse:      refuseNemotronDiarization,
		Program:     "sherpa-onnx-offline-speaker-diarization",
		ThreadsFlag: "--segmentation.num-threads",
		InputRate:   16000,
		Mono:        true,
		// the clustering step is quadratic in the number of turns
		MaxSeconds: 30 * 60,
		Options:    []string{"num_speakers", "threshold"},
		Needs: func(modelcatalog.Entry) []Dependency {
			return []Dependency{{Role: RoleEmbedding, Release: "speaker-recongition-models", Name: diarizationEmbedding}}
		},
		Discover: func(dir string) (Layout, error) {
			// reverb-v2 also ships sym_shape_infer_temp.onnx: only model*.onnx counts
			f, err := FindFile(dir, "model*.onnx", true)
			if err != nil {
				return nil, err
			}
			return Layout{RoleModel: f}, nil
		},
		Args: func(dir string, l Layout) []string {
			a := []string{"--segmentation.pyannote-model=" + l.Path(dir, RoleModel)}
			if l[RoleEmbedding] != "" {
				a = append(a, "--embedding.model="+l.Path(dir, RoleEmbedding))
			}
			return a
		},
		RunArgs: func(_ Layout, in RunInput) []string {
			var a []string
			if n, err := strconv.Atoi(in.Options["num_speakers"]); err == nil && n > 0 {
				a = append(a, "--clustering.num-clusters="+strconv.Itoa(n))
			} else if v := in.Options["threshold"]; v != "" {
				a = append(a, "--clustering.cluster-threshold="+v)
			}
			return append(a, in.Wav)
		},
		Parse: func(output []string, _ RunInput) (Result, error) {
			var r Result
			for _, line := range output {
				m := diarizationLineRe.FindStringSubmatch(line)
				if m == nil {
					continue
				}
				start, _ := strconv.ParseFloat(m[1], 64)
				end, _ := strconv.ParseFloat(m[2], 64)
				r.Segments = append(r.Segments, Segment{Start: start, End: end, Label: m[3]})
			}
			return r, nil // no segments = no speech found
		},
	})
}
