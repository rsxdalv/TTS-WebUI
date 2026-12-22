// Copyright 2022 Spotify AB
// Licensed under the Apache License, Version 2.0 (third_party/licenses/spotify-basic-pitch.Apache-2.0).
//
// This file is a translation to Go of parts of basic_pitch/note_creation.py and
// basic_pitch/inference.py of https://github.com/spotify/basic-pitch 0.4.0. Changed:
// rewritten in Go, the frequency limits are clamped to the piano's range, and silence
// does not make every onset NaN.

// Package basicpitch turns audio into notes and a MIDI file with Spotify's Basic Pitch
// model. The model runs on an ONNX Runtime library (ort_windows.go); everything before
// and after it is plain Go.
package basicpitch

import (
	"cmp"
	"math"
	"slices"
)

const (
	// SampleRate is what the model hears: mono audio at this rate.
	SampleRate = 22050

	fftHop = 256
	// windowSamples is one model input: two seconds less one hop.
	windowSamples = SampleRate*2 - fftHop
	// windowFrames is the frames the model answers for one window (22050/256 = 86 a second).
	framesPerSecond = SampleRate / fftHop
	windowFrames    = framesPerSecond * 2

	// overlapFrames of neighbouring windows cover the same audio; half is dropped from each.
	overlapFrames = 30
	overlapSample = overlapFrames * fftHop
	hopSamples    = windowSamples - overlapSample

	noteBins    = 88 // piano keys, from MIDI 21
	contourBins = 3 * noteBins
	midiOffset  = 21

	energyTolerance = 11 // frames under the threshold that end a note
	bendTolerance   = 25 // contour bins each side of a note searched for its bend
)

// Params are the choices of a transcription; DefaultParams are upstream's.
type Params struct {
	OnsetThreshold float64 // 0..1: how sure a note's start must be
	FrameThreshold float64 // 0..1: how sure a note must be to go on
	MinNoteMs      float64 // shorter notes are dropped
	MinFrequency   float64 // Hz, 0 = no limit
	MaxFrequency   float64 // Hz, 0 = no limit
}

// DefaultParams are the defaults of upstream's predict.
func DefaultParams() Params {
	return Params{OnsetThreshold: 0.5, FrameThreshold: 0.3, MinNoteMs: 127.70}
}

// Note is one transcribed note.
type Note struct {
	Start    float64 `json:"start"` // seconds
	End      float64 `json:"end"`
	Pitch    int     `json:"pitch"`    // MIDI note number
	Velocity int     `json:"velocity"` // 1..127
	// Bends are evenly spaced over the note, in thirds of a semitone; nil for a note
	// that sounds together with another (MIDI bends a whole channel).
	Bends []int `json:"bends,omitempty"`
}

// matrix is a frames x bins table.
type matrix struct {
	bins int
	v    []float64
}

func (m matrix) frames() int             { return len(m.v) / m.bins }
func (m matrix) at(t, f int) float64     { return m.v[t*m.bins+f] }
func (m matrix) set(t, f int, x float64) { m.v[t*m.bins+f] = x }

// inferOnsets adds onsets where a note's activation jumps.
func inferOnsets(onsets, frames matrix) matrix {
	const nDiff = 2
	diff := matrix{noteBins, make([]float64, len(frames.v))}
	var maxDiff, maxOnset float64
	for t := nDiff; t < frames.frames(); t++ {
		for f := range noteBins {
			d := math.Inf(1)
			for n := 1; n <= nDiff; n++ {
				d = min(d, frames.at(t, f)-frames.at(t-n, f))
			}
			d = max(d, 0)
			diff.set(t, f, d)
			maxDiff = max(maxDiff, d)
		}
	}
	if maxDiff == 0 {
		return onsets
	}
	for _, x := range onsets.v {
		maxOnset = max(maxOnset, x)
	}
	for i, x := range onsets.v {
		diff.v[i] = max(x, maxOnset*diff.v[i]/maxDiff)
	}
	return diff
}

// bin is the note bin of a frequency, inside 0..noteBins.
func bin(hz float64) int {
	k := int(math.RoundToEven(12*math.Log2(hz/440) + 69 - midiOffset))
	return max(0, min(noteBins, k))
}

type frameNote struct {
	start, end int
	pitch      int
	amplitude  float64
	bends      []int
}

// decode finds the notes in the model's note and onset activations. It changes both.
func decode(frames, onsets matrix, p Params) []frameNote {
	n := frames.frames()
	lo, hi := 0, noteBins
	if p.MinFrequency > 0 {
		lo = bin(p.MinFrequency)
	}
	if p.MaxFrequency > 0 {
		hi = bin(p.MaxFrequency)
	}
	for t := range n {
		for f := range noteBins {
			if f < lo || f >= hi {
				frames.set(t, f, 0)
				onsets.set(t, f, 0)
			}
		}
	}
	onsets = inferOnsets(onsets, frames)
	minLen := int(math.RoundToEven(p.MinNoteMs / 1000 * (float64(SampleRate) / fftHop)))
	left := matrix{noteBins, slices.Clone(frames.v)} // energy no note has taken yet
	clearAt := func(t, f int) {
		left.set(t, f, 0)
		if f+1 < noteBins {
			left.set(t, f+1, 0)
		}
		if f > 0 {
			left.set(t, f-1, 0)
		}
	}
	mean := func(start, end, f int) float64 {
		var sum float64
		for t := start; t < end; t++ {
			sum += frames.at(t, f)
		}
		return sum / float64(end-start)
	}
	var notes []frameNote

	// from the onsets (peaks in time), latest first
	for t := n - 2; t >= 1; t-- {
		for f := noteBins - 1; f >= 0; f-- {
			x := onsets.at(t, f)
			if x < p.OnsetThreshold || x <= onsets.at(t-1, f) || x <= onsets.at(t+1, f) {
				continue
			}
			i, k := t+1, 0
			for i < n-1 && k < energyTolerance {
				if left.at(i, f) < p.FrameThreshold {
					k++
				} else {
					k = 0
				}
				i++
			}
			i -= k
			if i-t <= minLen {
				continue
			}
			for j := t; j < i; j++ {
				clearAt(j, f)
			}
			notes = append(notes, frameNote{start: t, end: i, pitch: f + midiOffset, amplitude: mean(t, i, f)})
		}
	}

	// then from what energy is left, strongest first ("melodia trick"). Cells are only ever
	// cleared, so one sorted pass visits them in the order repeated argmax would.
	var cells []int
	for i, x := range left.v {
		if x > p.FrameThreshold {
			cells = append(cells, i)
		}
	}
	slices.SortFunc(cells, func(a, b int) int {
		return cmp.Or(cmp.Compare(left.v[b], left.v[a]), cmp.Compare(a, b))
	})
	for _, c := range cells {
		if left.v[c] == 0 {
			continue
		}
		mid, f := c/noteBins, c%noteBins
		left.v[c] = 0
		i, k := mid+1, 0
		for i < n-1 && k < energyTolerance {
			if left.at(i, f) < p.FrameThreshold {
				k++
			} else {
				k = 0
			}
			clearAt(i, f)
			i++
		}
		end := i - 1 - k
		i, k = mid-1, 0
		for i > 0 && k < energyTolerance {
			if left.at(i, f) < p.FrameThreshold {
				k++
			} else {
				k = 0
			}
			clearAt(i, f)
			i--
		}
		start := i + 1 + k
		if end-start <= minLen {
			continue
		}
		notes = append(notes, frameNote{start: start, end: end, pitch: f + midiOffset, amplitude: mean(start, end, f)})
	}
	return notes
}

// addBends follows each note's pitch in the contour activations.
func addBends(contours matrix, notes []frameNote) {
	for i := range notes {
		nt := &notes[i]
		centre := 3 * (nt.pitch - midiOffset)
		from, to := max(centre-bendTolerance, 0), min(contourBins, centre+bendTolerance+1)
		nt.bends = make([]int, 0, nt.end-nt.start)
		for t := nt.start; t < nt.end; t++ {
			best, bestAt := math.Inf(-1), 0
			for f := from; f < to; f++ {
				d := float64(f-centre) / 5 // a Gaussian window (std 5 bins) around the note
				if x := contours.at(t, f) * math.Exp(-0.5*d*d); x > best {
					best, bestAt = x, f
				}
			}
			nt.bends = append(nt.bends, bestAt-centre)
		}
	}
}

// frameTime is the second a frame starts at, corrected for what each window adds.
func frameTime(i int) float64 {
	const perWindow = float64(fftHop)/SampleRate*(windowFrames-float64(windowSamples)/fftHop) + 0.0018
	return float64(i*fftHop)/SampleRate - perWindow*float64(i/windowFrames)
}

// dropOverlappingBends removes the bends of notes that sound at the same time.
func dropOverlappingBends(notes []Note) {
	for i := range notes {
		for j := i + 1; j < len(notes) && notes[j].Start < notes[i].End; j++ {
			notes[i].Bends, notes[j].Bends = nil, nil
		}
	}
}

// notesOf turns the model's activations (frames x 88, 88 and 264) into notes, by start time.
func notesOf(note, onset, contour []float32, p Params) []Note {
	widen := func(bins int, v []float32) matrix {
		out := make([]float64, len(v))
		for i, x := range v {
			out[i] = float64(x)
		}
		return matrix{bins, out}
	}
	found := decode(widen(noteBins, note), widen(noteBins, onset), p)
	addBends(widen(contourBins, contour), found)
	out := make([]Note, len(found))
	for i, n := range found {
		out[i] = Note{Start: frameTime(n.start), End: frameTime(n.end), Pitch: n.pitch,
			Velocity: max(1, min(127, int(math.RoundToEven(127*n.amplitude)))), Bends: n.bends}
	}
	slices.SortFunc(out, func(a, b Note) int {
		return cmp.Or(cmp.Compare(a.Start, b.Start), cmp.Compare(a.End, b.End), cmp.Compare(a.Pitch, b.Pitch), cmp.Compare(a.Velocity, b.Velocity))
	})
	dropOverlappingBends(out)
	return out
}
