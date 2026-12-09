package onnx

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

func mustWriteEntry(t *testing.T, p *Platform, body, dir string) {
	t.Helper()
	full := filepath.Join(p.ModelsDir(), dir)
	if err := os.MkdirAll(full, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(full, platform.EntryFile), []byte(body), 0o644); err != nil {
		t.Fatal(err)
	}
}

// installFake installs a model of one asset with the given files through the real
// install path, served by a fake release; the platform runs the fake program.
func installFake(t *testing.T, release, asset string, body []byte) (*Platform, *Handler, Model) {
	t.Helper()
	d := newOnDemand(t)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { _, _ = w.Write(body) }))
	t.Cleanup(srv.Close)
	d.p.prefixes = []string{srv.URL + "/" + release + "/"}
	emit, log := collect()
	m, ok := d.p.InstallModel(context.Background(), ModelSpec{Name: asset, URL: d.p.prefixes[0] + asset, SHA256: sum(body), Size: int64(len(body))}, emit)
	if !ok {
		t.Fatalf("install: %v", *log)
	}
	return d.p, NewHandler(d.p, "tok", nil), m
}

func audioBody(pkg string) string {
	b, _ := json.Marshal(AudioRequest{Package: pkg, Audio: base64.StdEncoding.EncodeToString(fakeWav())})
	return string(b)
}

func TestTranscribeRoute(t *testing.T) {
	arc := archive("m", map[string]string{"t-encoder.onnx": "e", "t-encoder.int8.onnx": "e", "t-decoder.int8.onnx": "d", "t-tokens.txt": "t"})
	_, h, m := installFake(t, "asr-models", "sherpa-onnx-whisper-tiny.en.tar.bz2", arc)
	if m.Layout[RoleEncoder] != "t-encoder.int8.onnx" {
		t.Fatalf("the int8 build is used: %+v", m.Layout)
	}
	t.Setenv("ONNX_FAKE_OUTPUT", `{"lang": "", "text": " Hello there. ", "tokens": []}`)
	w := call(h, "POST", "/api/onnx/transcribe", audioBody(m.Package), "tok")
	var res AnalysisResult
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &res) != nil || res.Text != "Hello there." || !strings.Contains(res.Folder, "onnx_transcribe") {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
	if w := call(h, "POST", "/api/onnx/process", audioBody(m.Package), "tok"); w.Code != 400 {
		t.Fatalf("a transcribe model on another route: %d %s", w.Code, w.Body)
	}
	if w := call(h, "POST", "/api/onnx/transcribe", `{"package":"`+m.Package+`","audio":"bm90IGEgd2F2"}`, "tok"); w.Code != 400 {
		t.Fatalf("not a WAV: %d %s", w.Code, w.Body)
	}
}

func TestAnalyzeRoute(t *testing.T) {
	_, h, m := installFake(t, "asr-models", "silero_vad.onnx", []byte("model"))
	if m.Package != "onnx:silero_vad" || m.Layout["Silero"] != "silero_vad.onnx" {
		t.Fatalf("a bare .onnx asset: %+v", m)
	}
	t.Setenv("ONNX_FAKE_OUTPUT", "VadModelConfig(...)\n0.486 -- 3.296\n4.000 -- 5.5\nSaved to x")
	w := call(h, "POST", "/api/onnx/analyze", audioBody(m.Package), "tok")
	var res AnalysisResult
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &res) != nil || len(res.Segments) != 2 || res.Segments[0].End != 3.296 {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
}

func TestProcessRoute(t *testing.T) {
	p, h, m := installFake(t, "speech-enhancement-models", "gtcrn_simple.onnx", []byte("model"))
	w := call(h, "POST", "/api/onnx/process", audioBody(m.Package), "tok")
	var res ProcessResult
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &res) != nil || len(res.Files) != 1 || res.Files[0].Name != "enhanced" {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
	if _, err := os.Stat(filepath.Join(p.root.Dir(), filepath.FromSlash(res.Files[0].Wav))); err != nil {
		t.Fatal(err)
	}
}

func TestPunctuateRoute(t *testing.T) {
	arc := archive("m", map[string]string{"model.int8.onnx": "m"})
	_, h, m := installFake(t, "punctuation-models", "sherpa-onnx-punct-ct-transformer-zh-en-vocab272727-2024-04-12-int8.tar.bz2", arc)
	t.Setenv("ONNX_FAKE_OUTPUT", "Input text: a b\nOutput text: A, b.")
	w := call(h, "POST", "/api/onnx/punctuate", `{"package":"`+m.Package+`","input":"a b"}`, "tok")
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"A, b."`) {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
}

// A kind with Needs gets its second asset inside the model's folder (matcha's
// vocoder, diarization's embedding model).
func TestInstallWithADependency(t *testing.T) {
	registry["test-dep"] = Kind{Name: "test-dep", Shape: ShapeAnalyze, Releases: []string{"kws-models"},
		Match: func(e modelcatalog.Entry) bool { return e.Name == "main.onnx" },
		Needs: func(modelcatalog.Entry) []Dependency {
			return []Dependency{{Role: "Vocoder", Release: "vocoder-models", Name: "voc.onnx"}}
		},
		Program:  "sherpa-onnx-vad",
		Discover: func(string) (Layout, error) { return Layout{RoleModel: "main.onnx"}, nil },
		Args:     func(string, Layout) []string { return nil },
	}
	defer delete(registry, "test-dep")
	d := newOnDemand(t)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { _, _ = w.Write([]byte(r.URL.Path)) }))
	defer srv.Close()
	d.p.prefixes = []string{srv.URL + "/kws-models/"}
	d.p.lookup = func(_ context.Context, name string) (ModelSpec, error) {
		return ModelSpec{Name: name, URL: srv.URL + "/vocoder-models/" + name, SHA256: sum([]byte("/vocoder-models/" + name))}, nil
	}
	emit, log := collect()
	m, ok := d.p.InstallModel(context.Background(), ModelSpec{Name: "main.onnx", URL: srv.URL + "/kws-models/main.onnx", SHA256: sum([]byte("/kws-models/main.onnx"))}, emit)
	if !ok {
		t.Fatalf("install: %v", *log)
	}
	if m.Layout["Vocoder"] != "deps/Vocoder/voc.onnx" {
		t.Fatalf("%+v", m.Layout)
	}
	if _, err := os.Stat(m.Layout.Path(d.p.ModelDir(m), "Vocoder")); err != nil {
		t.Fatal(err)
	}
}

// The punctuation text lands after the label on Windows and before it on Linux.
func TestParsePunctuationBothOrders(t *testing.T) {
	for name, out := range map[string][]string{
		"windows": {"Input text: a b", "Output text: A, b."},
		"linux":   {"Input text: a b", "A, b.", "Output text:"},
		"after":   {"Input text: a b", "Output text:", "A, b."},
	} {
		r, err := parsePunctuation(out, RunInput{})
		if err != nil || r.Text != "A, b." {
			t.Errorf("%s: %q %v", name, r.Text, err)
		}
	}
}

// The checksum an install checks comes from the platform's catalog, whatever the
// request says.
func TestInstallIgnoresTheRequestsChecksum(t *testing.T) {
	d := newOnDemand(t)
	h := NewHandler(d.p, "tok", nil)
	w := call(h, "POST", "/api/onnx/install", `{"name":"vits-piper-en_US-amy-low.tar.bz2","sha256":"`+strings.Repeat("0", 64)+`"}`, "tok")
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"ok":true`) {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
	if w := call(h, "POST", "/api/onnx/install", `{"name":"nope.tar.bz2"}`, "tok"); w.Code != 400 {
		t.Fatalf("not in the catalog: %d %s", w.Code, w.Body)
	}
}
