package onnx

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/basicpitch"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// basic-pitch: audio to notes and a MIDI file (Spotify's Basic Pitch, a 230 KB model).
// sherpa-onnx has no program for it, so this executable is the program (Self): it runs
// the model on the ONNX Runtime library the sherpa-onnx engine ships, and does what
// comes before and after in Go (package basicpitch).

// basicPitchOptions are the options of a run and their limits.
var basicPitchOptions = []struct {
	name     string
	min, max float64
}{
	{"onset_threshold", 0.05, 0.95},
	{"frame_threshold", 0.05, 0.95},
	{"minimum_note_length", 0, 5000}, // ms
	{"minimum_frequency", 20, 5000},  // Hz
	{"maximum_frequency", 20, 5000},
}

func init() {
	var names []string
	for _, o := range basicPitchOptions {
		names = append(names, o.name)
	}
	Register(Kind{
		Name:       "basic-pitch",
		Shape:      ShapeAnalyze,
		Releases:   []string{"asr-models"}, // none of its assets: the model is pinned (pin.go)
		Match:      func(modelcatalog.Entry) bool { return false },
		PinnedOnly: true,
		Program:    basicpitch.Command,
		Self:       true,
		Discover: func(dir string) (Layout, error) {
			return Layout{RoleModel: "nmp.onnx"}, needFiles(dir, "nmp.onnx")
		},
		Args: func(dir string, l Layout) []string {
			return []string{"--model=" + l.Path(dir, RoleModel)}
		},
		InputRate:    basicpitch.SampleRate,
		Mono:         true,
		Options:      names,
		CheckOptions: checkBasicPitchOptions,
		RunArgs: func(_ Layout, in RunInput) []string {
			a := []string{
				"--input=" + in.Wav,
				"--midi=" + filepath.Join(in.OutDir, "notes.mid"),
				"--notes=" + filepath.Join(in.OutDir, "notes.json"),
			}
			for _, o := range basicPitchOptions {
				if v := strings.TrimSpace(in.Options[o.name]); v != "" {
					a = append(a, "--"+strings.ReplaceAll(o.name, "_", "-")+"="+v)
				}
			}
			return a
		},
		Parse: parseBasicPitch,
	})
}

func checkBasicPitchOptions(options map[string]string) error {
	for _, o := range basicPitchOptions {
		v := strings.TrimSpace(options[o.name])
		if v == "" {
			continue
		}
		if x, err := strconv.ParseFloat(v, 64); err != nil || !(x >= o.min && x <= o.max) {
			return fmt.Errorf("%s must be a number from %g to %g", o.name, o.min, o.max)
		}
	}
	return nil
}

// noteName is a MIDI note number as a name, C4 = 60.
func noteName(pitch int) string {
	names := [12]string{"C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"}
	return names[pitch%12] + strconv.Itoa(pitch/12-1)
}

func parseBasicPitch(_ []string, in RunInput) (Result, error) {
	b, err := os.ReadFile(filepath.Join(in.OutDir, "notes.json"))
	if err != nil {
		return Result{}, fmt.Errorf("basic-pitch wrote no notes")
	}
	var notes []basicpitch.Note
	if err := json.Unmarshal(b, &notes); err != nil {
		return Result{}, fmt.Errorf("basic-pitch's notes: %w", err)
	}
	res := Result{Text: fmt.Sprintf("%d notes", len(notes)), Midi: filepath.Join(in.OutDir, "notes.mid")}
	for _, n := range notes {
		res.Segments = append(res.Segments, Segment{Start: n.Start, End: n.End, Label: noteName(n.Pitch), Text: fmt.Sprintf("velocity %d", n.Velocity)})
	}
	return res, nil
}
