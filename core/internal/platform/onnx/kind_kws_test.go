package onnx

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

func TestKWSMatchesTheFiveAssets(t *testing.T) {
	n := 0
	for _, e := range snapshotEntries(t) {
		if k, ok := kindFor(e); ok && k.Name == "kws" {
			n++
			if e.Release != "kws-models" || !strings.Contains(e.Name, "-kws-") {
				t.Errorf("kws takes %s/%s", e.Release, e.Name)
			}
			if !NeedForEntry(e).Runnable {
				t.Errorf("%s is not runnable", e.Name)
			}
		}
	}
	if n != 5 {
		t.Errorf("kws takes %d assets, want 5", n)
	}
}

func touchKWSFiles(t *testing.T, dir string, names ...string) {
	t.Helper()
	for _, n := range names {
		p := filepath.Join(dir, filepath.FromSlash(n))
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, nil, 0o644); err != nil {
			t.Fatal(err)
		}
	}
}

// The file lists of the three kinds of archive (tar -tj of the real ones).
func TestKWSDiscover(t *testing.T) {
	for name, tc := range map[string]struct {
		files []string
		want  Layout
	}{
		"zh-en: two chunk sizes, keywords in test_wavs": {
			files: []string{
				"decoder-epoch-13-avg-2-chunk-16-left-64.onnx", "decoder-epoch-13-avg-2-chunk-8-left-64.onnx",
				"encoder-epoch-13-avg-2-chunk-16-left-64.int8.onnx", "encoder-epoch-13-avg-2-chunk-16-left-64.onnx",
				"encoder-epoch-13-avg-2-chunk-8-left-64.int8.onnx", "encoder-epoch-13-avg-2-chunk-8-left-64.onnx",
				"joiner-epoch-13-avg-2-chunk-16-left-64.int8.onnx", "joiner-epoch-13-avg-2-chunk-16-left-64.onnx",
				"joiner-epoch-13-avg-2-chunk-8-left-64.int8.onnx", "joiner-epoch-13-avg-2-chunk-8-left-64.onnx",
				"tokens.txt", "en.phone", "test_wavs/keywords.txt",
			},
			want: Layout{RoleEncoder: "encoder-epoch-13-avg-2-chunk-16-left-64.int8.onnx", RoleDecoder: "decoder-epoch-13-avg-2-chunk-16-left-64.onnx",
				RoleJoiner: "joiner-epoch-13-avg-2-chunk-16-left-64.int8.onnx", RoleTokens: "tokens.txt", roleKeywords: "test_wavs/keywords.txt"},
		},
		"wenetspeech: two epochs": {
			files: []string{
				"encoder-epoch-12-avg-2-chunk-16-left-64.onnx", "encoder-epoch-12-avg-2-chunk-16-left-64.int8.onnx",
				"decoder-epoch-12-avg-2-chunk-16-left-64.onnx", "decoder-epoch-12-avg-2-chunk-16-left-64.int8.onnx",
				"joiner-epoch-12-avg-2-chunk-16-left-64.onnx", "joiner-epoch-12-avg-2-chunk-16-left-64.int8.onnx",
				"encoder-epoch-99-avg-1-chunk-16-left-64.onnx", "encoder-epoch-99-avg-1-chunk-16-left-64.int8.onnx",
				"decoder-epoch-99-avg-1-chunk-16-left-64.onnx", "decoder-epoch-99-avg-1-chunk-16-left-64.int8.onnx",
				"joiner-epoch-99-avg-1-chunk-16-left-64.onnx", "joiner-epoch-99-avg-1-chunk-16-left-64.int8.onnx",
				"tokens.txt", "keywords.txt",
			},
			want: Layout{RoleEncoder: "encoder-epoch-12-avg-2-chunk-16-left-64.int8.onnx", RoleDecoder: "decoder-epoch-12-avg-2-chunk-16-left-64.int8.onnx",
				RoleJoiner: "joiner-epoch-12-avg-2-chunk-16-left-64.int8.onnx", RoleTokens: "tokens.txt", roleKeywords: "keywords.txt"},
		},
		"mobile: no int8 decoder": {
			files: []string{
				"encoder-epoch-12-avg-2-chunk-16-left-64.onnx", "encoder-epoch-12-avg-2-chunk-16-left-64.int8.onnx",
				"decoder-epoch-12-avg-2-chunk-16-left-64.onnx", "joiner-epoch-12-avg-2-chunk-16-left-64.int8.onnx",
				"tokens.txt",
			},
			want: Layout{RoleEncoder: "encoder-epoch-12-avg-2-chunk-16-left-64.int8.onnx", RoleDecoder: "decoder-epoch-12-avg-2-chunk-16-left-64.onnx",
				RoleJoiner: "joiner-epoch-12-avg-2-chunk-16-left-64.int8.onnx", RoleTokens: "tokens.txt"},
		},
	} {
		t.Run(name, func(t *testing.T) {
			dir := t.TempDir()
			touchKWSFiles(t, dir, tc.files...)
			got, err := discoverKWS(dir)
			if err != nil {
				t.Fatal(err)
			}
			if len(got) != len(tc.want) {
				t.Fatalf("layout %v, want %v", got, tc.want)
			}
			for role, f := range tc.want {
				if got[role] != f {
					t.Errorf("%s = %q, want %q", role, got[role], f)
				}
			}
		})
	}
	if _, err := discoverKWS(t.TempDir()); err == nil {
		t.Error("an empty folder was accepted")
	}
}

func TestKWSArgs(t *testing.T) {
	k := registry["kws"]
	l := Layout{RoleEncoder: "e.onnx", RoleDecoder: "d.onnx", RoleJoiner: "j.onnx", RoleTokens: "tokens.txt", roleKeywords: "keywords.txt"}
	args := k.Args("m", l)
	for _, want := range []string{"--encoder=" + filepath.Join("m", "e.onnx"), "--keywords-file=" + filepath.Join("m", "keywords.txt")} {
		if !slices.Contains(args, want) {
			t.Errorf("args %v lack %s", args, want)
		}
	}

	dir := t.TempDir()
	run := k.RunArgs(l, RunInput{Dir: dir, Wav: "in.wav", Options: map[string]string{
		"keywords": " L AY1 T AH1 P @LIGHT_UP \r\n\n w én @文\n", "threshold": "0.1", "score": "2"}})
	kf := filepath.Join(dir, "keywords.txt")
	want := []string{"--keywords-file=" + kf, "--keywords-threshold=0.1", "--keywords-score=2", "in.wav"}
	if !slices.Equal(run, want) {
		t.Errorf("run args %v, want %v", run, want)
	}
	if b, _ := os.ReadFile(kf); string(b) != "L AY1 T AH1 P @LIGHT_UP\nw én @文\n" {
		t.Errorf("keywords file %q", b)
	}

	// no keywords sent: the archive's list stays, nothing is written
	dir = t.TempDir()
	if run := k.RunArgs(l, RunInput{Dir: dir, Wav: "in.wav"}); !slices.Equal(run, []string{"in.wav"}) {
		t.Errorf("run args %v", run)
	}
	if _, err := os.Stat(filepath.Join(dir, "keywords.txt")); err == nil {
		t.Error("a keywords file was written for no keywords")
	}
}

func TestKWSParse(t *testing.T) {
	k := registry["kws"]
	// seen from the real program (v1.13.8, Linux): the config dump, then one JSON line per hit
	out := []string{
		`KeywordSpotterConfig(feat_config=..., keywords_file="k.txt")`,
		"Number of threads: 1",
		"/x/en_0.wav",
		``,
		`{"start_time":0.00, "keyword": "LIGHT_UP", "timestamps": [2.92, 2.96, 3.04, 3.20, 3.28], "tokens":["L", "AY1", "T", "AH1", "P"]}`,
		`{"start_time":0.00, "keyword": "文森特卡索", "timestamps": [1.00, 1.50], "tokens":["w"]}`,
		"RTF = 0.147/5.219 = 0.028",
	}
	r, err := k.Parse(out, RunInput{})
	if err != nil {
		t.Fatal(err)
	}
	// in the order of the clip
	if len(r.Segments) != 2 || r.Segments[0].Label != "文森特卡索" || r.Segments[1].Label != "LIGHT_UP" || r.Segments[1].Start != 2.92 || r.Segments[1].End != 3.28 {
		t.Errorf("segments %+v", r.Segments)
	}
	// nothing heard is a result
	if r, err := k.Parse([]string{"Number of threads: 1", "RTF = 0.1/5 = 0.02"}, RunInput{}); err != nil || len(r.Segments) != 0 {
		t.Errorf("no hits gave %+v, %v", r, err)
	}
}
