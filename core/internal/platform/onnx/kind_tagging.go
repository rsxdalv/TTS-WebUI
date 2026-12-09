package onnx

import (
	"errors"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// tagging: sound event classification with the zipformer or CED models of the
// audio-tagging-models release (527 AudioSet classes). The program prints the
// best classes of the whole clip, one `AudioEvent(name="..", index=N, prob=P)` per
// line, best first.
//
// Both families ship an fp32 model.onnx and a model.int8.onnx; the int8 build is
// preferred. The zipformer ones load with --zipformer-model, the CED ones with
// --ced-model.
func init() {
	Register(Kind{
		Name:     "tagging",
		Shape:    ShapeAnalyze,
		Releases: []string{"audio-tagging-models"},
		Match: func(e modelcatalog.Entry) bool {
			return strings.Contains(e.Name, "-audio-tagging-") && (strings.Contains(e.Name, "zipformer") || strings.Contains(e.Name, "-ced-"))
		},
		Program:   "sherpa-onnx-offline-audio-tagging",
		InputRate: 0, // any rate: the program resamples
		Mono:      true,
		Options:   []string{"top_k"},
		Discover: func(dir string) (Layout, error) {
			f, err := FindFile(dir, "model*.onnx", true)
			if err != nil {
				return nil, err
			}
			if err := needFiles(dir, "class_labels_indices.csv"); err != nil {
				return nil, err
			}
			l := Layout{RoleModel: f, "Labels": "class_labels_indices.csv"}
			if isCED(dir) {
				l["Ced"] = f // the same file name in both families: only the flag differs
			}
			return l, nil
		},
		Args: func(dir string, l Layout) []string {
			flag := "--zipformer-model="
			if l["Ced"] != "" {
				flag = "--ced-model="
			}
			return []string{flag + l.Path(dir, RoleModel), "--labels=" + l.Path(dir, "Labels")}
		},
		RunArgs: func(_ Layout, in RunInput) []string {
			a := []string{"--top-k=" + topK(in.Options["top_k"])}
			return append(a, in.Wav)
		},
		Parse: parseTagging,
	})
}

// isCED: the CED archives say so in their README ("converted from .../RicherMans/CED"),
// and the installed folder is named after the asset.
func isCED(dir string) bool {
	if b, err := os.ReadFile(filepath.Join(dir, "README.md")); err == nil && strings.Contains(string(b), "RicherMans/CED") {
		return true
	}
	return strings.Contains(filepath.Base(dir), "ced-")
}

func topK(v string) string {
	if n, err := strconv.Atoi(v); err == nil && n >= 1 && n <= 50 {
		return strconv.Itoa(n)
	}
	return "5"
}

var taggingLineRe = regexp.MustCompile(`AudioEvent\(name="(.*)", index=\d+, prob=([0-9.eE+-]+)\)`)

func parseTagging(output []string, _ RunInput) (Result, error) {
	var r Result
	for _, line := range output {
		m := taggingLineRe.FindStringSubmatch(strings.TrimRight(line, "\r"))
		if m == nil {
			continue
		}
		p, _ := strconv.ParseFloat(m[2], 64)
		r.Labels = append(r.Labels, Label{Name: m[1], Score: p})
	}
	if len(r.Labels) == 0 {
		return r, errors.New("the runtime printed no labels")
	}
	return r, nil
}
