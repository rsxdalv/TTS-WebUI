package onnx

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/audiocpp"
)

const (
	// MaxText is the longest text input one run takes (it goes on the program's
	// command line).
	MaxText = 4000
	// MaxAudio is the largest input clip (about 25 minutes of 16 kHz mono).
	MaxAudio = 48 << 20
	// MaxReference is the largest reference clip.
	MaxReference = 5 << 20
)

// Request is one run of an installed model. Which fields count depends on the
// shape of its kind.
type Request struct {
	Package string  // the entry
	Text    string  // speech, punctuate
	Voice   int     // speech: speaker id 0..Voices-1
	Speed   float64 // speech: 1 = normal; 0 = normal; otherwise 0.25 to 4
	Audio   []byte  // transcribe, process, analyze: a 16-bit PCM WAV

	Language      string // speech, for kinds with Languages
	Reference     []byte // speech, for kinds with Reference: a 16-bit PCM WAV
	ReferenceText string
	Options       map[string]string // names the kind lists
}

// OutputFile is one audio file a run produced.
type OutputFile struct {
	Name string // the file's name without .wav: "enhanced", "vocals"
	Wav  []byte
}

// Output is the result of a run.
type Output struct {
	Model    Model
	Shape    Shape
	Text     string
	Segments []Segment
	Labels   []Label
	Files    []OutputFile // speech and process; the first is the main one
	Midi     []byte       // a MIDI file, for kinds that write one
	// Input is the input clip as the program got it, and Seconds its length
	// (audio shapes).
	Input   []byte
	Seconds float64
	// RunSeconds is how long the program ran (not download or install) and
	// PeakMemMB its peak resident set; 0 where the system does not say (Windows).
	RunSeconds float64
	PeakMemMB  float64
}

// ErrInvalid marks a request the caller got wrong (HTTP 400).
var ErrInvalid = errors.New("invalid request")

func invalidf(format string, a ...any) error {
	return fmt.Errorf("%w: %s", ErrInvalid, fmt.Sprintf(format, a...))
}

func checkText(what, t string) error {
	switch {
	case t == "":
		return invalidf("the %s is empty", what)
	case !utf8.ValidString(t) || strings.ContainsRune(t, 0):
		return invalidf("the %s is not valid UTF-8 text", what)
	case utf8.RuneCountInString(t) > MaxText:
		return invalidf("the %s is longer than %d characters", what, MaxText)
	case strings.HasPrefix(t, "-"):
		// The text is an argument of the program; one that starts with a dash would be
		// read as an option.
		return invalidf("the %s may not start with a dash", what)
	}
	return nil
}

// check refuses a request the runtime should not get, rather than adjusting it;
// only the white space around the texts is trimmed.
func (p *Platform) check(r Request) (Model, Kind, error) {
	m, ok := p.model(r.Package)
	if !ok {
		return m, Kind{}, invalidf("%s is not an onnx entry", r.Package)
	}
	k, ok := registry[m.Kind]
	if !ok {
		return m, k, invalidf("%s is a kind of model this version does not know", m.Title)
	}
	for name, v := range r.Options {
		if !slices.Contains(k.Options, name) {
			return m, k, invalidf("%s takes no option %q", m.Title, name)
		}
		if !utf8.ValidString(v) || strings.ContainsRune(v, 0) || len(v) > MaxText {
			return m, k, invalidf("option %q is not usable text", name)
		}
	}
	if k.CheckOptions != nil {
		if err := k.CheckOptions(r.Options); err != nil {
			return m, k, invalidf("%v", err)
		}
	}
	switch {
	case k.Shape.takesAudio():
		switch {
		case len(r.Audio) == 0:
			return m, k, invalidf("there is no audio")
		case len(r.Audio) > MaxAudio:
			return m, k, invalidf("the audio is larger than %d MB", MaxAudio>>20)
		}
	case k.Shape == ShapePunctuate:
		if err := checkText("text", strings.TrimSpace(r.Text)); err != nil {
			return m, k, err
		}
	default: // speech
		if err := checkText("text", strings.TrimSpace(r.Text)); err != nil {
			return m, k, err
		}
		switch {
		case r.Voice < 0:
			return m, k, invalidf("voice must be 0 or more")
		case m.Voices > 0 && r.Voice >= m.Voices: // Voices 0 = not known: the runtime says if it is too high
			return m, k, invalidf("voice must be 0 to %d", m.Voices-1)
		case r.Speed != 0 && (r.Speed < 0.25 || r.Speed > 4):
			return m, k, invalidf("speed must be between 0.25 and 4")
		case r.Language != "" && !slices.Contains(k.Languages, r.Language):
			return m, k, invalidf("%s takes no language %q", m.Title, r.Language)
		case k.Reference && len(r.Reference) == 0:
			return m, k, invalidf("%s speaks in the voice of a reference clip: send one", m.Title)
		case !k.Reference && len(r.Reference) > 0:
			return m, k, invalidf("%s takes no reference clip", m.Title)
		case len(r.Reference) > MaxReference:
			return m, k, invalidf("the reference clip is larger than %d MB", MaxReference>>20)
		}
		if k.ReferenceText {
			if err := checkText("reference text", strings.TrimSpace(r.ReferenceText)); err != nil {
				return m, k, err
			}
		}
	}
	return m, k, nil
}

// prepare writes the run's input files into its folder.
func prepare(k Kind, r Request, in *RunInput) ([]byte, error) {
	if k.Shape.takesAudio() {
		convert := audiocpp.ConvertWAV
		if k.Stereo {
			convert = func(b []byte, rate int, _ bool) ([]byte, float64, error) { return audiocpp.ConvertWAVStereo(b, rate) }
		}
		wav, secs, err := convert(r.Audio, k.InputRate, k.Mono)
		if err != nil {
			return nil, invalidf("the audio: %v", err)
		}
		if k.MaxSeconds > 0 && secs > k.MaxSeconds {
			return nil, invalidf("this model takes at most %.0f seconds at a time, the clip is %.0f", k.MaxSeconds, secs)
		}
		in.Wav, in.Seconds = filepath.Join(in.Dir, "input.wav"), secs
		return wav, os.WriteFile(in.Wav, wav, 0o644)
	}
	if len(r.Reference) > 0 {
		wav, _, err := audiocpp.ConvertWAV(r.Reference, 0, true)
		if err != nil {
			return nil, invalidf("the reference clip: %v", err)
		}
		in.Reference = filepath.Join(in.Dir, "reference.wav")
		return nil, os.WriteFile(in.Reference, wav, 0o644)
	}
	return nil, nil
}

// speechRunArgs is the RunArgs of a speech kind that sets none.
func speechRunArgs(k Kind, in RunInput) []string {
	a := []string{fmt.Sprintf("--sid=%d", in.Voice)}
	if k.SpeedFlag != "" {
		a = append(a, fmt.Sprintf("%s=%g", k.SpeedFlag, 1/in.Speed))
	}
	if in.Language != "" && k.LanguageFlag != "" {
		a = append(a, k.LanguageFlag+"="+in.Language)
	}
	if in.Reference != "" {
		a = append(a, "--reference-audio="+in.Reference)
		if in.ReferenceText != "" {
			a = append(a, "--reference-text="+in.ReferenceText)
		}
	}
	return append(a, "--output-filename="+filepath.Join(in.OutDir, "out.wav"), in.Text)
}

// Run runs an installed model once. Cancelling ctx kills the program; the
// temporary folder is removed in every case, so nothing is left behind.
func (p *Platform) Run(ctx context.Context, r Request) (Output, error) {
	m, k, err := p.check(r)
	if err != nil {
		return Output{}, err
	}
	if st := p.engineReady(ctx, m.engine()); !st.Ready {
		return Output{}, errors.New(st.Detail)
	}
	if es := p.EntryStatus(ctx, platform.Entry{Package: r.Package}); !es.Installed {
		return Output{}, fmt.Errorf("%s is not installed", m.Title)
	}
	tmpRoot := filepath.Join(p.Dir(), "tmp")
	if err := os.MkdirAll(tmpRoot, 0o755); err != nil {
		return Output{}, err
	}
	dir, err := os.MkdirTemp(tmpRoot, "gen-")
	if err != nil {
		return Output{}, err
	}
	defer os.RemoveAll(dir)
	in := RunInput{Dir: dir, OutDir: filepath.Join(dir, "out"), Text: strings.TrimSpace(r.Text), Voice: r.Voice, Speed: r.Speed,
		Language: r.Language, ReferenceText: strings.TrimSpace(r.ReferenceText), Options: r.Options}
	if in.Speed == 0 {
		in.Speed = 1
	}
	if err := os.Mkdir(in.OutDir, 0o755); err != nil {
		return Output{}, err
	}
	input, err := prepare(k, r, &in)
	if err != nil {
		return Output{}, err
	}
	var runArgs []string
	if k.RunArgs != nil {
		l := m.Layout
		runArgs = k.RunArgs(l, in)
	} else {
		runArgs = speechRunArgs(k, in)
	}
	e := platform.Entry{Package: r.Package}
	c, err := p.Command(&e, append([]string{logicalName(k.Program)}, runArgs...))
	if err != nil {
		return Output{}, err
	}
	var lines []string
	stats, runErr := platform.RunMeasured(ctx, c, func(l string) { lines = append(lines, l) })
	if ctx.Err() != nil {
		return Output{}, ctx.Err()
	}
	if runErr != nil {
		return Output{}, fmt.Errorf("the onnx runtime failed: %v: %s", runErr, trimTail(lines, 3))
	}
	var res Result
	if k.Parse != nil {
		if res, err = k.Parse(lines, in); err != nil {
			return Output{}, fmt.Errorf("%w: %s", err, trimTail(lines, 3))
		}
	}
	out := Output{Model: m, Shape: k.Shape, Text: res.Text, Segments: res.Segments, Labels: res.Labels, Input: input, Seconds: in.Seconds,
		RunSeconds: stats.Wall.Seconds(), PeakMemMB: float64(stats.PeakMemKB) / 1024}
	if res.Midi != "" {
		if out.Midi, err = os.ReadFile(res.Midi); err != nil {
			return Output{}, fmt.Errorf("the onnx runtime wrote no MIDI file: %s", trimTail(lines, 3))
		}
	}
	if k.Shape == ShapeSpeech || k.Shape == ShapeProcess {
		files := res.Files
		if len(files) == 0 {
			files, _ = filepath.Glob(filepath.Join(in.OutDir, "*.wav"))
		}
		for _, f := range files {
			b, err := os.ReadFile(f)
			if err != nil {
				return Output{}, err
			}
			out.Files = append(out.Files, OutputFile{Name: strings.TrimSuffix(filepath.Base(f), ".wav"), Wav: b})
		}
		if len(out.Files) == 0 {
			return Output{}, fmt.Errorf("the onnx runtime wrote no clip: %s", trimTail(lines, 3))
		}
	}
	return out, nil
}

// Generate is Run for a speech model: the WAV it wrote.
func (p *Platform) Generate(ctx context.Context, r Request) ([]byte, error) {
	out, err := p.Run(ctx, r)
	if err != nil {
		return nil, err
	}
	if out.Shape != ShapeSpeech {
		return nil, invalidf("%s is not a speech model", out.Model.Title)
	}
	return out.Files[0].Wav, nil
}
