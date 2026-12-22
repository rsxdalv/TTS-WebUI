package basicpitch

import "errors"

// Model runs the network on one window of windowSamples samples and answers
// windowFrames frames: note and onset activations (88 bins each) and contour (264).
type Model func(window []float32) (note, onset, contour []float32, err error)

// Transcribe finds the notes of mono audio at SampleRate (samples -1..1).
func Transcribe(model Model, audio []float32, p Params) ([]Note, error) {
	if len(audio) == 0 {
		return nil, errors.New("the audio has no samples")
	}
	// half an overlap of silence in front, as half of each window's overlap is dropped
	padded := append(make([]float32, overlapSample/2, overlapSample/2+len(audio)), audio...)
	var note, onset, contour []float32
	window := make([]float32, windowSamples)
	const trim = overlapFrames / 2
	for i := 0; i < len(padded); i += hopSamples {
		clear(window[copy(window, padded[i:]):])
		n, o, c, err := model(window)
		if err != nil {
			return nil, err
		}
		if len(n) != windowFrames*noteBins || len(o) != windowFrames*noteBins || len(c) != windowFrames*contourBins {
			return nil, errors.New("the model answered in another shape than Basic Pitch's")
		}
		note = append(note, n[trim*noteBins:(windowFrames-trim)*noteBins]...)
		onset = append(onset, o[trim*noteBins:(windowFrames-trim)*noteBins]...)
		contour = append(contour, c[trim*contourBins:(windowFrames-trim)*contourBins]...)
	}
	// cut what the padding of the last window added
	frames := min(int(float64(len(audio))*(float64(framesPerSecond)/SampleRate)), len(note)/noteBins)
	return notesOf(note[:frames*noteBins], onset[:frames*noteBins], contour[:frames*contourBins], p), nil
}
