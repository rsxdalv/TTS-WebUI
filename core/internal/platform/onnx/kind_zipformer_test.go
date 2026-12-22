package onnx

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// The zipformer kind takes the offline Zipformer assets of asr-models: 39 names,
// of which the fp16 builds are listed but refused (the 2 GiB cap is applied on the
// catalog entry's size, not here).
func TestZipformerTakesTheOfflineOnes(t *testing.T) {
	var matched, runnable int
	for _, e := range snapshotEntries(t) {
		if e.Release != "asr-models" {
			continue
		}
		k, ok := kindFor(e)
		isZ := strings.Contains(e.Name, "zipformer")
		switch {
		case ok && k.Name == "zipformer":
			matched++
			if IsStreaming(e.Name) {
				t.Errorf("%s is a streaming model", e.Name)
			}
			if NeedForEntry(e).Runnable {
				runnable++
			}
		case isZ && !IsStreaming(e.Name):
			t.Errorf("%s is an offline Zipformer but belongs to %q", e.Name, k.Name)
		}
	}
	t.Logf("zipformer: %d names matched, %d runnable", matched, runnable)
	if matched != 39 {
		t.Errorf("matched %d, want 39", matched)
	}
	if NeedForEntry(modelcatalog.NewEntry("asr-models", "sherpa-onnx-zipformer-ctc-small-zh-fp16-2025-07-16.tar.bz2")).Runnable {
		t.Error("an fp16 build should be refused")
	}
	if !NeedForEntry(modelcatalog.NewEntry("asr-models", "sherpa-onnx-zipformer-vi-30M-int8-2026-02-09.tar.bz2")).Runnable {
		t.Error("the vi-30M int8 model must run")
	}
}

func TestZipformerLayouts(t *testing.T) {
	k := registry["zipformer"]
	for name, c := range map[string]struct {
		files map[string]string
		want  Layout
		args  []string
	}{
		"transducer int8": {
			map[string]string{"encoder.int8.onnx": "e", "decoder.onnx": "d", "joiner.int8.onnx": "j", "tokens.txt": "t", "bpe.model": "b"},
			Layout{RoleEncoder: "encoder.int8.onnx", RoleDecoder: "decoder.onnx", RoleJoiner: "joiner.int8.onnx", RoleTokens: "tokens.txt"},
			[]string{"--encoder=", "--decoder=", "--joiner=", "--tokens="},
		},
		"transducer with both builds": {
			map[string]string{"encoder-epoch-99-avg-1.onnx": "e", "encoder-epoch-99-avg-1.int8.onnx": "e", "decoder-epoch-99-avg-1.onnx": "d",
				"decoder-epoch-99-avg-1.int8.onnx": "d", "joiner-epoch-99-avg-1.onnx": "j", "joiner-epoch-99-avg-1.int8.onnx": "j", "tokens.txt": "t"},
			Layout{RoleEncoder: "encoder-epoch-99-avg-1.int8.onnx", RoleDecoder: "decoder-epoch-99-avg-1.int8.onnx", RoleJoiner: "joiner-epoch-99-avg-1.int8.onnx", RoleTokens: "tokens.txt"},
			[]string{"--encoder=", "--decoder=", "--joiner=", "--tokens="},
		},
		"icefall wenetspeech folders": {
			map[string]string{"exp/encoder-epoch-12-avg-4.int8.onnx": "e", "exp/encoder-epoch-12-avg-4.onnx": "e", "exp/decoder-epoch-12-avg-4.onnx": "d",
				"exp/joiner-epoch-12-avg-4.int8.onnx": "j", "data/lang_char/tokens.txt": "t", "data/lang_char/words.txt": "w"},
			Layout{RoleEncoder: "exp/encoder-epoch-12-avg-4.int8.onnx", RoleDecoder: "exp/decoder-epoch-12-avg-4.onnx", RoleJoiner: "exp/joiner-epoch-12-avg-4.int8.onnx", RoleTokens: "data/lang_char/tokens.txt"},
			[]string{"--encoder=", "--decoder=", "--joiner=", "--tokens="},
		},
		"ctc": {
			map[string]string{"model.int8.onnx": "m", "model.onnx": "m", "tokens.txt": "t", "HLG.fst": "h", "words.txt": "w"},
			Layout{RoleModel: "model.int8.onnx", RoleTokens: "tokens.txt"},
			[]string{"--zipformer-ctc-model=", "--tokens="},
		},
	} {
		dir := t.TempDir()
		writeZipformerFiles(t, dir, c.files)
		l, err := k.Discover(dir)
		if err != nil {
			t.Errorf("%s: %v", name, err)
			continue
		}
		if len(l) != len(c.want) {
			t.Errorf("%s: %v, want %v", name, l, c.want)
		}
		for role, f := range c.want {
			if l[role] != f {
				t.Errorf("%s: %s = %q, want %q", name, role, l[role], f)
			}
		}
		args := k.Args(dir, l)
		if len(args) != len(c.args) {
			t.Errorf("%s: %v", name, args)
			continue
		}
		for i, a := range args {
			if !strings.HasPrefix(a, c.args[i]) || strings.HasSuffix(a, "=") {
				t.Errorf("%s: arg %d is %q", name, i, a)
			}
		}
	}
	// a model without its tokens, and one with nothing to run, are refused
	for name, files := range map[string]map[string]string{
		"no tokens": {"model.onnx": "m"},
		"no model":  {"tokens.txt": "t"},
	} {
		dir := t.TempDir()
		writeZipformerFiles(t, dir, files)
		if _, err := k.Discover(dir); err == nil {
			t.Errorf("%s: accepted", name)
		}
	}
}

func TestZipformerRuns(t *testing.T) {
	arc := archive("m", map[string]string{"encoder.int8.onnx": "e", "decoder.onnx": "d", "joiner.int8.onnx": "j", "tokens.txt": "t"})
	_, h, m := installFake(t, "asr-models", "sherpa-onnx-zipformer-vi-30M-int8-2026-02-09.tar.bz2", arc)
	if m.Kind != "zipformer" || m.Layout[RoleJoiner] != "joiner.int8.onnx" {
		t.Fatalf("%+v", m)
	}
	t.Setenv("ONNX_FAKE_OUTPUT", `{"lang": "", "text": " xin chào ", "tokens": []}`)
	w := call(h, "POST", "/api/onnx/transcribe", audioBody(m.Package), "tok")
	var res AnalysisResult
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &res) != nil || res.Text != "xin chào" {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
}

func writeZipformerFiles(t *testing.T, dir string, files map[string]string) {
	t.Helper()
	for name, body := range files {
		p := filepath.Join(dir, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
}
