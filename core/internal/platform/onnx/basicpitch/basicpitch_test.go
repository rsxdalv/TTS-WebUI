package basicpitch

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"math"
	"os"
	"testing"
)

// testdata/upstream.json is what upstream basic-pitch 0.4.0 (note_creation.py) answered
// for the activations this generator makes.
type goldenCase struct {
	Seed   int         `json:"seed"`
	Frames int         `json:"frames"`
	Onset  float64     `json:"onset"`
	Frame  float64     `json:"frame"`
	MinMs  float64     `json:"min_ms"`
	MinHz  float64     `json:"min_hz"`
	MaxHz  float64     `json:"max_hz"`
	Notes  [][]float64 `json:"notes"` // start, end, pitch, velocity
	MIDI   string      `json:"midi"`
}

func activations(seed, n int) (note, onset, contour []float32) {
	x := uint64(seed)
	r := func() float64 {
		x = (x*1103515245 + 12345) % (1 << 31)
		return float64(x>>7) / (1 << 24)
	}
	noise := func(size int) []float32 {
		out := make([]float32, size)
		for i := range out {
			out[i] = float32(r() * 0.25)
		}
		return out
	}
	note, onset, contour = noise(n*noteBins), noise(n*noteBins), noise(n*contourBins)
	for b := range n / 8 {
		p := int(r() * noteBins)
		switch b % 9 {
		case 0:
			p = 0
		case 1:
			p = noteBins - 1
		}
		start, length := int(r()*float64(n-1)), 3+int(r()*70)
		level := 0.35 + r()*0.55
		for t := start; t < min(n, start+length); t++ {
			note[t*noteBins+p] = float32(level + r()*0.1)
			c := max(0, min(contourBins-1, 3*p+int(r()*9)-3))
			contour[t*contourBins+c] = float32(level + r()*0.1)
		}
		if b%2 == 0 {
			onset[start*noteBins+p] = float32(0.4 + r()*0.6)
		}
	}
	return note, onset, contour
}

// The notes and the MIDI file are upstream's, byte for byte.
func TestSameAsUpstream(t *testing.T) {
	b, err := os.ReadFile("testdata/upstream.json")
	if err != nil {
		t.Fatal(err)
	}
	var cases []goldenCase
	if err := json.Unmarshal(b, &cases); err != nil {
		t.Fatal(err)
	}
	total := 0
	for _, c := range cases {
		note, onset, contour := activations(c.Seed, c.Frames)
		got := notesOf(note, onset, contour, Params{OnsetThreshold: c.Onset, FrameThreshold: c.Frame, MinNoteMs: c.MinMs,
			MinFrequency: c.MinHz, MaxFrequency: c.MaxHz})
		if len(got) != len(c.Notes) {
			t.Fatalf("seed %d: %d notes, upstream %d", c.Seed, len(got), len(c.Notes))
		}
		for i, n := range got {
			w := c.Notes[i]
			if math.Abs(n.Start-w[0]) > 1e-9 || math.Abs(n.End-w[1]) > 1e-9 || n.Pitch != int(w[2]) || n.Velocity != int(w[3]) {
				t.Fatalf("seed %d note %d: %+v, upstream %v", c.Seed, i, n, w)
			}
		}
		want, err := base64.StdEncoding.DecodeString(c.MIDI)
		if err != nil {
			t.Fatal(err)
		}
		if file := MIDI(got); !bytes.Equal(file, want) {
			t.Fatalf("seed %d: the MIDI file differs from upstream's (%d bytes, upstream %d)", c.Seed, len(file), len(want))
		}
		total += len(got)
	}
	if total < 100 {
		t.Fatalf("only %d notes compared", total)
	}
}

// A fake model that hears one note in every frame of every window: the windows overlap,
// the overlap is dropped and the end is cut to the audio's length.
func TestTranscribeJoinsWindows(t *testing.T) {
	var starts []float32
	model := func(window []float32) ([]float32, []float32, []float32, error) {
		if len(window) != windowSamples {
			t.Fatalf("a window of %d samples", len(window))
		}
		starts = append(starts, window[overlapSample])
		note := make([]float32, windowFrames*noteBins)
		for i := 39; i < len(note); i += noteBins { // A0 + 39 = C4
			note[i] = 0.8
		}
		return note, make([]float32, windowFrames*noteBins), make([]float32, windowFrames*contourBins), nil
	}
	audio := make([]float32, 5*SampleRate)
	for i := range audio {
		audio[i] = float32(i)
	}
	notes, err := Transcribe(model, audio, DefaultParams())
	if err != nil {
		t.Fatal(err)
	}
	if len(starts) != 4 {
		t.Fatalf("%d windows", len(starts))
	}
	for i, got := range starts[:3] { // each window starts a hop further, after half an overlap of silence (the fourth is past the end there)
		if want := float32(i*hopSamples + overlapSample/2); got != want {
			t.Errorf("window %d holds sample %v at the overlap, want %v", i, got, want)
		}
	}
	if len(notes) != 1 || notes[0].Pitch != 60 || notes[0].Start > 0.05 || notes[0].End < 4.8 || notes[0].End > 5 {
		t.Fatalf("notes: %+v", notes)
	}
}

func TestSilenceHasNoNotes(t *testing.T) {
	model := func([]float32) ([]float32, []float32, []float32, error) {
		return make([]float32, windowFrames*noteBins), make([]float32, windowFrames*noteBins), make([]float32, windowFrames*contourBins), nil
	}
	notes, err := Transcribe(model, make([]float32, SampleRate), DefaultParams())
	if err != nil || len(notes) != 0 {
		t.Fatalf("%v %v", notes, err)
	}
	if _, err := Transcribe(model, nil, DefaultParams()); err == nil {
		t.Error("no audio was accepted")
	}
}
