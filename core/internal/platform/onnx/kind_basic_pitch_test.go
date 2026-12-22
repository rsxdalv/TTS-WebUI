package onnx

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform"
)

const basicPitchPackage = "tts_webui_onnx.basic_pitch"

// basicPitchFixture is an installed Basic Pitch with fake downloads; the test binary
// stands in for the program.
func basicPitchFixture(t *testing.T) *fixture {
	t.Helper()
	f := newFixture(t)
	m, ok := ModelFor(basicPitchPackage)
	if !ok {
		t.Fatal("the model is not pinned")
	}
	m.Archive = Archive{URL: f.p.models[0].Archive.URL, SHA256: f.p.models[0].Archive.SHA256}
	m.Files, m.Layout = []string{"model.int8.onnx"}, Layout{RoleModel: "model.int8.onnx"}
	f.p.models = append(f.p.models, m)
	emit, lines := collect()
	ctx := context.Background()
	if err := f.p.Install(ctx, emit); err != nil || !f.p.Create(ctx, platform.Entry{Package: m.Package}, emit) {
		t.Fatalf("install: %v %v", err, *lines)
	}
	return f
}

// The program is this executable, told where the engine's ONNX Runtime is.
func TestBasicPitchCommand(t *testing.T) {
	f := basicPitchFixture(t)
	f.p.program = nil
	c, err := f.p.Command(&platform.Entry{Package: basicPitchPackage}, []string{"basic-pitch", "--input=in.wav"})
	if err != nil {
		t.Fatal(err)
	}
	self, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	if c.Program != self || c.Args[0] != "basic-pitch" || !strings.HasPrefix(c.Args[1], "--runtime=") ||
		!strings.HasSuffix(c.Args[1], filepath.Join("bin", "onnxruntime.dll")) || !strings.HasPrefix(c.Args[2], "--model=") ||
		!slices.Contains(c.Args, "--num-threads=2") || c.Args[len(c.Args)-1] != "--input=in.wav" {
		t.Errorf("%s %q", c.Program, c.Args)
	}
}

func TestBasicPitchOptions(t *testing.T) {
	f := basicPitchFixture(t)
	for _, bad := range []map[string]string{
		{"onset_threshold": "2"}, {"frame_threshold": "NaN"}, {"minimum_note_length": "-1"},
		{"minimum_frequency": "loud"}, {"melodia": "no"},
	} {
		_, err := f.p.Run(context.Background(), Request{Package: basicPitchPackage, Audio: fakeWav(), Options: bad})
		if !errors.Is(err, ErrInvalid) {
			t.Errorf("%v: %v", bad, err)
		}
	}
	k := registry["basic-pitch"]
	a := k.RunArgs(nil, RunInput{Wav: "in.wav", OutDir: "out", Options: map[string]string{"onset_threshold": " 0.6 ", "frame_threshold": ""}})
	if !slices.Contains(a, "--onset-threshold=0.6") || strings.Contains(strings.Join(a, " "), "--frame-threshold") {
		t.Errorf("args %q", a)
	}
}

// What the program wrote becomes named notes, and the MIDI file is kept in History
// beside the clip.
func TestBasicPitchAnalyzeKeepsTheMIDIFile(t *testing.T) {
	f := basicPitchFixture(t)
	k := registry["basic-pitch"]
	t.Cleanup(func() { registry["basic-pitch"] = k })
	fake := k
	fake.RunArgs = func(l Layout, in RunInput) []string { // the files the real program would write
		notes := `[{"start":0.5,"end":1,"pitch":60,"velocity":90},{"start":1,"end":2,"pitch":70,"velocity":80}]`
		if err := os.WriteFile(filepath.Join(in.OutDir, "notes.json"), []byte(notes), 0o644); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(in.OutDir, "notes.mid"), []byte("MThd fake"), 0o644); err != nil {
			t.Fatal(err)
		}
		return k.RunArgs(l, in)
	}
	registry["basic-pitch"] = fake

	body, _ := json.Marshal(AudioRequest{Package: basicPitchPackage, Audio: base64.StdEncoding.EncodeToString(fakeWav())})
	req := httptest.NewRequest(http.MethodPost, Prefix+"analyze", strings.NewReader(string(body)))
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	NewHandler(f.p, "", nil).listen(w, req, ShapeAnalyze)
	var res AnalysisResult
	if w.Code != http.StatusOK || json.Unmarshal(w.Body.Bytes(), &res) != nil {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
	if res.Text != "2 notes" || len(res.Segments) != 2 || res.Segments[0].Label != "C4" || res.Segments[1].Label != "A#4" {
		t.Errorf("%+v", res)
	}
	if !strings.HasSuffix(res.Midi, ".mid") || !strings.HasPrefix(res.Midi, res.Folder+"/") {
		t.Fatalf("midi %q in %q", res.Midi, res.Folder)
	}
	b, err := os.ReadFile(filepath.Join(f.p.root.Dir(), filepath.FromSlash(res.Midi)))
	if err != nil || string(b) != "MThd fake" {
		t.Errorf("%q %v", b, err)
	}
}
