package onnx

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sort"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

const roleKeywords = "Keywords" // the archive's own example keyword file, when it has one

// kws: keyword spotting with the streaming zipformer models of the kws-models
// release, run on sherpa-onnx-keyword-spotter. The program wants the keywords already
// split into the model's tokens, one phrase per line (pinyin initials and finals for
// Chinese, BPE pieces or phones for English), see the example keywords.txt of each
// archive; a trailing "@name" names the phrase in the output. When a request sends
// no keywords the archive's own list is used.
func init() {
	Register(Kind{
		Name:     "kws",
		Shape:    ShapeAnalyze,
		Releases: []string{"kws-models"},
		Match: func(e modelcatalog.Entry) bool {
			return e.Task == modelcatalog.TaskKWS && strings.HasPrefix(e.Name, "sherpa-onnx-kws-")
		},
		Program:   "sherpa-onnx-keyword-spotter",
		InputRate: 16000,
		Mono:      true,
		Options:   []string{"keywords", "threshold", "score"},
		Discover:  discoverKWS,
		Args: func(dir string, l Layout) []string {
			a := []string{
				"--encoder=" + l.Path(dir, RoleEncoder),
				"--decoder=" + l.Path(dir, RoleDecoder),
				"--joiner=" + l.Path(dir, RoleJoiner),
				"--tokens=" + l.Path(dir, RoleTokens),
			}
			if f := l.Path(dir, roleKeywords); f != "" {
				// the archive's own list; the request's, when it has one, comes later and wins
				a = append(a, "--keywords-file="+f)
			}
			return a
		},
		RunArgs: func(_ Layout, in RunInput) []string {
			var a []string
			if kw := keywordLines(in.Options["keywords"]); kw != "" {
				f := filepath.Join(in.Dir, "keywords.txt")
				if err := os.WriteFile(f, []byte(kw), 0o644); err == nil {
					a = append(a, "--keywords-file="+f)
				}
			}
			if v := in.Options["threshold"]; v != "" {
				a = append(a, "--keywords-threshold="+v)
			}
			if v := in.Options["score"]; v != "" {
				a = append(a, "--keywords-score="+v)
			}
			return append(a, in.Wav)
		},
		Parse: parseKWS,
	})
}

// keywordLines is the keywords of a request, one phrase per line without empty lines.
func keywordLines(s string) string {
	var out []string
	for _, line := range strings.Split(strings.ReplaceAll(s, "\r", ""), "\n") {
		if line = strings.TrimSpace(line); line != "" {
			out = append(out, line)
		}
	}
	if len(out) == 0 {
		return ""
	}
	return strings.Join(out, "\n") + "\n"
}

// discoverKWS finds the three transducer files. An archive may hold several builds
// of them: chunk 8 and 16 (the first of those is picked: the runtime reads the chunk
// from the model), two epochs (epoch 12, the one the documentation uses), plain and
// int8 (int8 preferred).
func discoverKWS(dir string) (Layout, error) {
	l := Layout{}
	for role, name := range map[string]string{RoleEncoder: "encoder", RoleDecoder: "decoder", RoleJoiner: "joiner"} {
		var f string
		var err error
		for _, pattern := range []string{name + "-epoch-12-*chunk-16*.onnx", name + "-*chunk-16*.onnx", name + "-*.onnx"} {
			if f, err = FindFile(dir, pattern, true); err == nil {
				break
			}
		}
		if err != nil {
			return nil, err
		}
		l[role] = f
	}
	if err := needFiles(dir, "tokens.txt"); err != nil {
		return nil, err
	}
	l[RoleTokens] = "tokens.txt"
	for _, f := range []string{"keywords.txt", "test_wavs/keywords.txt"} {
		if _, err := os.Stat(filepath.Join(dir, filepath.FromSlash(f))); err == nil {
			l[roleKeywords] = f
			break
		}
	}
	return l, nil
}

// parseKWS reads one JSON object per detection from anywhere in the output:
//
//	{"start_time":0.00, "keyword": "LIGHT_UP", "timestamps": [2.92, 3.28], "tokens":["L", "AY1"]}
//
// start_time is where the stream the program decoded started (0), the timestamps
// are those of the tokens, so the segment runs from the first to the last of them.
// No detection is a result, not an error.
func parseKWS(output []string, _ RunInput) (Result, error) {
	var r Result
	for _, line := range output {
		line = strings.TrimSpace(line)
		if !strings.HasPrefix(line, `{"start_time"`) {
			continue
		}
		var d struct {
			Keyword    string    `json:"keyword"`
			Timestamps []float64 `json:"timestamps"`
		}
		if json.Unmarshal([]byte(line), &d) != nil || d.Keyword == "" {
			continue
		}
		s := Segment{Label: d.Keyword, Text: d.Keyword}
		if n := len(d.Timestamps); n > 0 {
			s.Start, s.End = d.Timestamps[0], d.Timestamps[n-1]
		}
		r.Segments = append(r.Segments, s)
	}
	// the program prints a hit when it is sure of it, which is not in the order of the clip
	sort.SliceStable(r.Segments, func(i, j int) bool { return r.Segments[i].Start < r.Segments[j].Start })
	return r, nil
}
