package onnx

import (
	"context"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/audiocpp"
)

// The sentence spoken in testdata/quick-brown-fox.wav (16 kHz mono, made with
// Kitten nano, Apache-2.0).
const foxSentence = "The quick brown fox jumps over the lazy dog."

// The Linux build of RuntimeVersion, for validation only: the app offers Windows.
var linuxValidationRuntime = Archive{
	URL:    "https://github.com/k2-fsa/sherpa-onnx/releases/download/v1.13.8/sherpa-onnx-v1.13.8-linux-x64-shared.tar.bz2",
	SHA256: "c0bdb7907d3a74bba1d55d22bf4d9fa75586cf1530614ebe88a27b9118e015c4",
}

type validation struct {
	Asset   string    `json:"asset"`
	OK      bool      `json:"ok"`
	Kind    string    `json:"kind,omitempty"`
	Shape   Shape     `json:"shape,omitempty"`
	Layout  Layout    `json:"layout,omitempty"`
	Text    string    `json:"text,omitempty"`
	Files   []string  `json:"files,omitempty"`
	Found   []Segment `json:"segments,omitempty"`
	Labels  []Label   `json:"labels,omitempty"`
	Error   string    `json:"error,omitempty"`
	LogTail []string  `json:"log,omitempty"`
	// the program's wall time in seconds (not download or install) and, on Linux,
	// its peak resident set in MB
	RunSeconds float64 `json:"run_seconds,omitempty"`
	PeakMemMB  float64 `json:"peak_mem_mb,omitempty"`
}

// TestValidateModels installs each named asset through the app's own install
// path, runs it once with the real program and checks the output mechanically.
// tests/sherpa-validate/run.sh drives it.
//
//	ONNX_VALIDATE_ROOT     scratch install root (kept between runs: the runtime stays)
//	ONNX_VALIDATE_ASSETS   comma separated asset names, as the catalog lists them
//	ONNX_VALIDATE_WAV      input clip for audio models instead of the default
//	ONNX_VALIDATE_TEXT     text for speech and punctuation models
//	ONNX_VALIDATE_OPTIONS  "name=value;name=value" for the run
//	ONNX_VALIDATE_KEEP     1 = keep the installed models
func TestValidateModels(t *testing.T) {
	dir, assets := os.Getenv("ONNX_VALIDATE_ROOT"), os.Getenv("ONNX_VALIDATE_ASSETS")
	if dir == "" || assets == "" {
		t.Skip("set ONNX_VALIDATE_ROOT and ONNX_VALIDATE_ASSETS (tests/sherpa-validate/run.sh)")
	}
	root, err := paths.New(dir)
	if err != nil {
		t.Fatal(err)
	}
	o := Options{Root: root, Threads: runtime.NumCPU()}
	if runtime.GOOS == "linux" && runtime.GOARCH == "amd64" {
		rt := linuxValidationRuntime
		o.Runtime = &rt
		o.Env = []string{"LD_LIBRARY_PATH=" + filepath.Join(root.Dir(), "platforms", Name, "runtime", "lib")}
	}
	p := New(o)
	for _, asset := range strings.Split(assets, ",") {
		if asset = strings.TrimSpace(asset); asset == "" {
			continue
		}
		t.Run(asset, func(t *testing.T) {
			v := validate(t, p, asset)
			b, _ := json.MarshalIndent(v, "", "  ")
			t.Logf("%s", b)
			if !v.OK {
				t.Fail()
			}
		})
	}
}

func validate(t *testing.T, p *Platform, asset string) (v validation) {
	ctx := context.Background()
	v.Asset = asset
	var log []string
	emit := func(l string) { log = append(log, l) }
	fail := func(format string, a ...any) validation {
		v.Error = fmt.Sprintf(format, a...)
		if len(log) > 6 {
			log = log[len(log)-6:]
		}
		v.LogTail = log
		return v
	}
	spec, err := p.Spec(ctx, asset)
	if err != nil {
		return fail("%v", err)
	}
	m, ok := p.InstallModel(ctx, spec, emit)
	if !ok {
		return fail("install failed")
	}
	if os.Getenv("ONNX_VALIDATE_KEEP") != "1" {
		defer p.Remove(ctx, platform.Entry{Package: m.Package}, func(string) {})
	}
	k := registry[m.Kind]
	v.Kind, v.Shape, v.Layout = m.Kind, k.Shape, m.Layout

	clip, err := os.ReadFile(filepath.Join("testdata", "quick-brown-fox.wav"))
	if err != nil {
		return fail("%v", err)
	}
	// a model of another language is given a clip of its own archive, and then any
	// transcript counts; English or unknown ones must hear the sentence
	words := true
	if own := os.Getenv("ONNX_VALIDATE_WAV"); own != "" {
		clip, err = os.ReadFile(own)
		words = false
	} else if k.Shape == ShapeTranscribe && m.Language != "" && !strings.HasPrefix(m.Language, "en") {
		wavs, _ := filepath.Glob(filepath.Join(p.ModelDir(m), "test_wavs", "*.wav"))
		if len(wavs) > 0 {
			clip, err = os.ReadFile(wavs[0])
			words = false
		}
	}
	if err != nil {
		return fail("%v", err)
	}
	req := Request{Package: m.Package, Text: os.Getenv("ONNX_VALIDATE_TEXT")}
	if s := os.Getenv("ONNX_VALIDATE_OPTIONS"); s != "" {
		req.Options = map[string]string{}
		for _, kv := range strings.Split(s, ";") {
			name, val, _ := strings.Cut(kv, "=")
			req.Options[name] = val
		}
	}
	switch {
	case k.Shape.takesAudio():
		req.Audio = clip
	case k.Shape == ShapePunctuate && req.Text == "":
		req.Text = "the weather is nice today do you want to go for a walk"
	case k.Shape == ShapeSpeech:
		if req.Text == "" {
			req.Text = foxSentence
		}
		if k.Reference {
			req.Reference, req.ReferenceText = clip, foxSentence
		}
		if len(k.Languages) > 0 {
			req.Language = k.Languages[0]
		}
	}
	out, err := p.Run(ctx, req)
	if err != nil {
		return fail("%v", err)
	}
	v.Text, v.Found, v.Labels = out.Text, out.Segments, out.Labels
	v.RunSeconds, v.PeakMemMB = out.RunSeconds, out.PeakMemMB
	switch k.Shape {
	case ShapeSpeech, ShapeProcess:
		for _, f := range out.Files {
			secs, loud, err := measure(f.Wav)
			if err != nil {
				return fail("%s: %v", f.Name, err)
			}
			v.Files = append(v.Files, fmt.Sprintf("%s %.2fs peak %d", f.Name, secs, loud))
		}
		secs, loud, _ := measure(out.Files[0].Wav)
		if secs < 0.5 || secs > 60 || loud < 1000 {
			return fail("the main file is %.2f s with peak %d: silent or an implausible length", secs, loud)
		}
	case ShapeTranscribe:
		if out.Text == "" {
			return fail("no transcript")
		}
		if words {
			heard, want := strings.ToLower(out.Text), []string{"quick", "brown", "fox", "jumps", "lazy", "dog"}
			n := 0
			for _, w := range want {
				if strings.Contains(heard, w) {
					n++
				}
			}
			if n < 4 {
				return fail("heard %q, %d of %d words", out.Text, n, len(want))
			}
		}
	case ShapeAnalyze:
		if len(out.Segments) == 0 && len(out.Labels) == 0 {
			return fail("nothing found in the clip")
		}
	case ShapePunctuate:
		if out.Text == "" || out.Text == req.Text {
			return fail("the text came back unchanged: %q", out.Text)
		}
	}
	v.OK = true
	return v
}

// measure is a WAV's length and its loudest sample.
func measure(wav []byte) (float64, int, error) {
	b, secs, err := audiocpp.ConvertWAV(wav, 0, true)
	if err != nil {
		return 0, 0, err
	}
	peak := 0
	for i := 44; i+1 < len(b); i += 2 {
		if v := int(int16(binary.LittleEndian.Uint16(b[i:]))); v > peak {
			peak = v
		} else if -v > peak {
			peak = -v
		}
	}
	return secs, peak, nil
}
