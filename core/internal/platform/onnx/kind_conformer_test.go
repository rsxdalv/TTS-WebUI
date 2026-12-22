package onnx

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// The conformer kind takes the three old offline Conformer transducers of asr-models.
func TestConformerTakesTheOldOfflineOnes(t *testing.T) {
	var matched, runnable int
	for _, e := range snapshotEntries(t) {
		if e.Release != "asr-models" {
			continue
		}
		k, ok := kindFor(e)
		isC := strings.HasPrefix(e.Name, "sherpa-onnx-conformer-")
		switch {
		case ok && k.Name == "conformer":
			matched++
			if !isC {
				t.Errorf("%s is not an old Conformer", e.Name)
			}
			if NeedForEntry(e).Runnable {
				runnable++
			}
		case isC:
			t.Errorf("%s belongs to %q", e.Name, k.Name)
		}
	}
	t.Logf("conformer: %d names matched, %d runnable", matched, runnable)
	if matched != 3 || runnable != 3 {
		t.Errorf("matched %d, runnable %d, want 3 and 3", matched, runnable)
	}
	// the streaming Conformers and the NeMo ones are other kinds'
	for _, n := range []string{
		"sherpa-onnx-streaming-conformer-en-2023-05-09.tar.bz2",
		"sherpa-onnx-nemo-ctc-en-conformer-small.tar.bz2",
	} {
		if k, ok := kindFor(modelcatalog.NewEntry("asr-models", n)); ok && k.Name == "conformer" {
			t.Errorf("%s taken by conformer", n)
		}
	}
}

func TestConformerLayout(t *testing.T) {
	k := registry["conformer"]
	files := map[string]string{
		"encoder-epoch-99-avg-1.int8.onnx": "e", "encoder-epoch-99-avg-1.onnx": "e",
		"decoder-epoch-99-avg-1.int8.onnx": "d", "decoder-epoch-99-avg-1.onnx": "d",
		"joiner-epoch-99-avg-1.int8.onnx": "j", "joiner-epoch-99-avg-1.onnx": "j",
		"tokens.txt": "t", "test_wavs/0.wav": "w", "export-onnx-stateless3.sh": "s",
	}
	dir := t.TempDir()
	conformerWriteFiles(t, dir, files)
	l, err := k.Discover(dir)
	if err != nil {
		t.Fatal(err)
	}
	want := Layout{RoleEncoder: "encoder-epoch-99-avg-1.int8.onnx", RoleDecoder: "decoder-epoch-99-avg-1.int8.onnx",
		RoleJoiner: "joiner-epoch-99-avg-1.int8.onnx", RoleTokens: "tokens.txt"}
	if len(l) != len(want) {
		t.Errorf("%v, want %v", l, want)
	}
	for role, f := range want {
		if l[role] != f {
			t.Errorf("%s = %q, want %q", role, l[role], f)
		}
	}
	args := k.Args(dir, l)
	for i, p := range []string{"--encoder=", "--decoder=", "--joiner=", "--tokens="} {
		if len(args) != 4 || !strings.HasPrefix(args[i], p) || strings.HasSuffix(args[i], "=") {
			t.Fatalf("args %v", args)
		}
	}
	// a model without its joiner or tokens is refused
	for name, drop := range map[string]string{"no joiner": "joiner", "no tokens": "tokens"} {
		d := t.TempDir()
		f := map[string]string{}
		for n, b := range files {
			if !strings.Contains(n, drop) {
				f[n] = b
			}
		}
		conformerWriteFiles(t, d, f)
		if _, err := k.Discover(d); err == nil {
			t.Errorf("%s: accepted", name)
		}
	}
}

func TestConformerRuns(t *testing.T) {
	arc := archive("m", map[string]string{"encoder-epoch-99-avg-1.int8.onnx": "e", "decoder-epoch-99-avg-1.int8.onnx": "d",
		"joiner-epoch-99-avg-1.int8.onnx": "j", "tokens.txt": "t"})
	_, h, m := installFake(t, "asr-models", "sherpa-onnx-conformer-en-2023-03-18.tar.bz2", arc)
	if m.Kind != "conformer" || m.Layout[RoleJoiner] != "joiner-epoch-99-avg-1.int8.onnx" {
		t.Fatalf("%+v", m)
	}
	t.Setenv("ONNX_FAKE_OUTPUT", `{"lang": "", "text": " hello world ", "tokens": []}`)
	w := call(h, "POST", "/api/onnx/transcribe", audioBody(m.Package), "tok")
	var res AnalysisResult
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &res) != nil || res.Text != "hello world" {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
}

func conformerWriteFiles(t *testing.T, dir string, files map[string]string) {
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
