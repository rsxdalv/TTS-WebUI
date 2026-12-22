package audiocpp

import "errors"

// ConvertWAV reads a 16-bit PCM WAV and returns it at the given sample rate
// (0 = keep it) and, when mono is set, mixed down to one channel, with its length
// in seconds. It is for other platforms that take audio input (onnx).
func ConvertWAV(b []byte, rate int, mono bool) ([]byte, float64, error) {
	w, err := readPCM16(b)
	if err != nil {
		return nil, 0, err
	}
	if w.frames() == 0 {
		return nil, 0, errors.New("the audio has no samples")
	}
	if mono && w.Channels > 1 {
		out := make([]int16, w.frames())
		for i := range out {
			sum := 0
			for c := 0; c < w.Channels; c++ {
				sum += int(w.Samples[i*w.Channels+c])
			}
			out[i] = int16(sum / w.Channels)
		}
		w = pcm16{Rate: w.Rate, Channels: 1, Samples: out}
	}
	if rate > 0 && w.Rate != rate {
		w = w.resampled(rate)
	}
	return w.bytes(), float64(w.frames()) / float64(w.Rate), nil
}

// ConvertWAVStereo is ConvertWAV for a program that wants two channels: a mono
// clip is copied to both, a clip with more than two keeps its first two.
func ConvertWAVStereo(b []byte, rate int) ([]byte, float64, error) {
	w, err := readPCM16(b)
	if err != nil {
		return nil, 0, err
	}
	if w.frames() == 0 {
		return nil, 0, errors.New("the audio has no samples")
	}
	if w.Channels != 2 {
		out := make([]int16, 2*w.frames())
		for i := 0; i < w.frames(); i++ {
			out[2*i] = w.Samples[i*w.Channels]
			out[2*i+1] = w.Samples[i*w.Channels+min(1, w.Channels-1)]
		}
		w = pcm16{Rate: w.Rate, Channels: 2, Samples: out}
	}
	if rate > 0 && w.Rate != rate {
		w = w.resampled(rate)
	}
	return w.bytes(), float64(w.frames()) / float64(w.Rate), nil
}
