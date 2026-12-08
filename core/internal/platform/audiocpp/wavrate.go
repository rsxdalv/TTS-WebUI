package audiocpp

import (
	"encoding/binary"
	"errors"
	"fmt"
	"math"
)

// pcm16 is a 16-bit PCM WAV held as interleaved samples. The audio tasks (vc, sep) read
// their input through it: a separation model wants one sample rate (44.1 kHz for HTDemucs,
// BS-RoFormer and Mel-Band RoFormer) and audio.cpp's server answers an inline WAV of another
// rate with an error, so Process converts it here instead.
type pcm16 struct {
	Rate     int
	Channels int
	Samples  []int16 // interleaved, len = frames * Channels
}

func (w pcm16) frames() int {
	if w.Channels == 0 {
		return 0
	}
	return len(w.Samples) / w.Channels
}

// readPCM16 reads a 16-bit integer PCM WAV (format 1, or WAVE_FORMAT_EXTENSIBLE with 16 bits).
// A data chunk that claims more than the file has (a streamed WAV) is cut to what is there.
func readPCM16(b []byte) (pcm16, error) {
	if len(b) < 12 || string(b[:4]) != "RIFF" || string(b[8:12]) != "WAVE" {
		return pcm16{}, errors.New("not a WAV file")
	}
	var w pcm16
	bits, format := 0, 0
	for i := 12; i+8 <= len(b); {
		id, n := string(b[i:i+4]), int(binary.LittleEndian.Uint32(b[i+4:i+8]))
		body := b[i+8:]
		if n > len(body) || n < 0 {
			n = len(body)
		}
		switch id {
		case "fmt ":
			if n < 16 {
				return pcm16{}, errors.New("a short fmt chunk")
			}
			format = int(binary.LittleEndian.Uint16(body[0:2]))
			w.Channels = int(binary.LittleEndian.Uint16(body[2:4]))
			w.Rate = int(binary.LittleEndian.Uint32(body[4:8]))
			bits = int(binary.LittleEndian.Uint16(body[14:16]))
		case "data":
			if w.Rate == 0 || w.Channels == 0 {
				return pcm16{}, errors.New("the data chunk comes before the fmt chunk")
			}
			if bits != 16 || (format != 1 && format != 0xFFFE) {
				return pcm16{}, fmt.Errorf("%d-bit audio (format %d): only 16-bit PCM WAV is taken", bits, format)
			}
			frame := 2 * w.Channels
			n -= n % frame
			w.Samples = make([]int16, n/2)
			for j := range w.Samples {
				w.Samples[j] = int16(binary.LittleEndian.Uint16(body[2*j:]))
			}
			return w, nil
		}
		i += 8 + n + n&1
	}
	return pcm16{}, errors.New("the WAV file has no data chunk")
}

// bytes is the 16-bit PCM WAV file of the samples.
func (w pcm16) bytes() []byte {
	n := len(w.Samples) * 2
	b := make([]byte, 44+n)
	copy(b, "RIFF")
	binary.LittleEndian.PutUint32(b[4:], uint32(36+n))
	copy(b[8:], "WAVEfmt ")
	binary.LittleEndian.PutUint32(b[16:], 16)
	binary.LittleEndian.PutUint16(b[20:], 1)
	binary.LittleEndian.PutUint16(b[22:], uint16(w.Channels))
	binary.LittleEndian.PutUint32(b[24:], uint32(w.Rate))
	binary.LittleEndian.PutUint32(b[28:], uint32(w.Rate*2*w.Channels))
	binary.LittleEndian.PutUint16(b[32:], uint16(2*w.Channels))
	binary.LittleEndian.PutUint16(b[34:], 16)
	copy(b[36:], "data")
	binary.LittleEndian.PutUint32(b[40:], uint32(n))
	for i, s := range w.Samples {
		binary.LittleEndian.PutUint16(b[44+2*i:], uint16(s))
	}
	return b
}

// zeroCrossings is the half-width of the resampling filter in input samples at the input
// rate when converting up, scaled up by the ratio when converting down (so the filter always
// has this many lobes). 16 is a sharp, slow-to-compute filter that is still a second or two
// for a five-minute stereo song.
const zeroCrossings = 16

// resampled converts to another sample rate with a Hann-windowed sinc low-pass (cut at the
// lower of the two Nyquist rates, so converting down does not alias). The weights depend only
// on the fractional position, so they are computed once per distinct phase (a table of
// to/gcd(from, to) rows; a ratio with more phases than maxPhases is computed per frame).
func (w pcm16) resampled(to int) pcm16 {
	if to <= 0 || w.Rate == to || w.frames() == 0 {
		return w
	}
	from, ch := w.Rate, w.Channels
	frames := w.frames()
	outFrames := int(math.Round(float64(frames) * float64(to) / float64(from)))
	fc := 1.0 // cutoff as a fraction of the input Nyquist
	if to < from {
		fc = float64(to) / float64(from)
	}
	half := int(math.Ceil(zeroCrossings / fc)) // input samples each side
	g := gcd(from, to)
	phases := to / g
	const maxPhases = 8192
	var table [][]float32
	if phases <= maxPhases {
		table = make([][]float32, phases)
	}
	taps := 2 * half
	weights := func(frac float64) []float32 {
		out := make([]float32, taps)
		var sum float64
		for k := 0; k < taps; k++ {
			d := float64(k-half+1) - frac // input sample (floor(t)-half+1+k) minus t
			x := math.Pi * fc * d
			s := 1.0
			if x != 0 {
				s = math.Sin(x) / x
			}
			win := 0.5 + 0.5*math.Cos(math.Pi*d/float64(half))
			v := fc * s * win
			out[k] = float32(v)
			sum += v
		}
		for k := range out {
			out[k] = float32(float64(out[k]) / sum)
		}
		return out
	}
	res := make([]int16, outFrames*ch)
	step := from / g // input phase units per output frame, out of `phases`
	for i := 0; i < outFrames; i++ {
		pos := i * step // in 1/phases input samples
		base, ph := pos/phases, pos%phases
		var wt []float32
		if table != nil {
			if table[ph] == nil {
				table[ph] = weights(float64(ph) / float64(phases))
			}
			wt = table[ph]
		} else {
			wt = weights(float64(ph) / float64(phases))
		}
		first := base - half + 1
		for c := 0; c < ch; c++ {
			var acc float32
			for k, v := range wt {
				j := first + k
				if j < 0 || j >= frames {
					continue
				}
				acc += v * float32(w.Samples[j*ch+c])
			}
			switch {
			case acc > 32767:
				acc = 32767
			case acc < -32768:
				acc = -32768
			}
			res[i*ch+c] = int16(math.Round(float64(acc)))
		}
	}
	return pcm16{Rate: to, Channels: ch, Samples: res}
}

func gcd(a, b int) int {
	for b != 0 {
		a, b = b, a%b
	}
	return a
}
