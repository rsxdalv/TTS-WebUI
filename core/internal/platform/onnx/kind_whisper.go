package onnx

import (
	"encoding/json"
	"errors"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// whisper: archives hold <size>-encoder.onnx, <size>-decoder.onnx (each also as
// .int8.onnx, which is the one used) and <size>-tokens.txt. Whisper takes one
// window of 30 s; a longer clip is refused rather than cut by the runtime.
func init() {
	Register(Kind{
		Name:       "whisper",
		Shape:      ShapeTranscribe,
		Releases:   []string{"asr-models"},
		Match:      func(e modelcatalog.Entry) bool { return e.Kind == "whisper" && !IsStreaming(e.Name) },
		Refuse:     refuseFP16,
		Program:    "sherpa-onnx-offline",
		InputRate:  16000,
		Mono:       true,
		MaxSeconds: 30,
		Options:    []string{"language", "task"},
		Discover: func(dir string) (Layout, error) {
			l := Layout{}
			for role, pattern := range map[string]string{RoleEncoder: "*-encoder*.onnx", RoleDecoder: "*-decoder*.onnx", RoleTokens: "*tokens.txt"} {
				f, err := FindFile(dir, pattern, true)
				if err != nil {
					return nil, err
				}
				l[role] = f
			}
			return l, nil
		},
		Args: func(dir string, l Layout) []string {
			return []string{
				"--whisper-encoder=" + l.Path(dir, RoleEncoder),
				"--whisper-decoder=" + l.Path(dir, RoleDecoder),
				"--tokens=" + l.Path(dir, RoleTokens),
			}
		},
		RunArgs: func(_ Layout, in RunInput) []string {
			var a []string
			if v := in.Options["language"]; v != "" {
				a = append(a, "--whisper-language="+v)
			}
			if v := in.Options["task"]; v != "" {
				a = append(a, "--whisper-task="+v)
			}
			return append(a, in.Wav)
		},
		Parse: func(output []string, _ RunInput) (Result, error) { return ParseASR(output) },
	})
}

// ParseASR reads the JSON line sherpa-onnx-offline and sherpa-onnx print for a
// clip: {"lang": ..., "text": ..., "timestamps": [...], ...}. The last such line
// wins. Every transcribe kind can use it.
func ParseASR(output []string) (Result, error) {
	for i := len(output) - 1; i >= 0; i-- {
		line := strings.TrimSpace(output[i])
		if !strings.HasPrefix(line, "{") || !strings.Contains(line, `"text"`) {
			continue
		}
		var r struct {
			Text string `json:"text"`
			Lang string `json:"lang"`
		}
		if json.Unmarshal([]byte(line), &r) != nil {
			continue
		}
		res := Result{Text: strings.TrimSpace(r.Text)}
		if r.Lang != "" {
			res.Labels = []Label{{Name: strings.Trim(r.Lang, "<|>")}}
		}
		return res, nil
	}
	return Result{}, errors.New("the runtime printed no transcript")
}
