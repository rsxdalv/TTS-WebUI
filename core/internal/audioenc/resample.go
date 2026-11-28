package audioenc

import "math"

// resample converts interleaved audio between sample rates with a windowed-sinc
// filter (16 zero crossings each side, Hann window), polyphase when the rates
// share a small ratio (44100 -> 48000 is 160/147). Samples outside the input
// are taken as silence.
func resample(in []int16, ch, from, to int) []int16 {
	if from == to {
		return in
	}
	frames := len(in) / ch
	outFrames := int((int64(frames)*int64(to) + int64(from)/2) / int64(from))
	g := gcd(from, to)
	up, down := to/g, from/g

	cut := math.Min(1, float64(to)/float64(from)) // low-pass when going down
	half := int(math.Ceil(16 / cut))              // taps each side, in input samples
	taps := 2 * half
	weights := func(frac, base int) []float64 {
		t := float64(base) + float64(frac)/float64(up)
		w := make([]float64, taps)
		var sum float64
		for k := range w {
			x := float64(base-half+1+k) - t
			if math.Abs(x) < float64(half) {
				w[k] = cut * sinc(cut*x) * (0.5 + 0.5*math.Cos(math.Pi*x/float64(half)))
			}
			sum += w[k]
		}
		for k := range w {
			w[k] /= sum // unity gain at DC for every phase
		}
		return w
	}
	var table [][]float64
	if up <= 2048 {
		table = make([][]float64, up)
		for f := range table {
			table[f] = weights(f, 0)
		}
	}

	out := make([]int16, outFrames*ch)
	for i := 0; i < outFrames; i++ {
		pos := int64(i) * int64(down)
		base, frac := int(pos/int64(up)), int(pos%int64(up))
		var w []float64
		if table != nil {
			w = table[frac]
		} else {
			w = weights(frac, base)
		}
		first := base - half + 1 // input frame the first tap reads
		for c := 0; c < ch; c++ {
			var acc float64
			for k, wk := range w {
				if j := first + k; j >= 0 && j < frames {
					acc += wk * float64(in[j*ch+c])
				}
			}
			out[i*ch+c] = int16(math.Round(math.Max(-32768, math.Min(32767, acc))))
		}
	}
	return out
}

func sinc(x float64) float64 {
	if x == 0 {
		return 1
	}
	return math.Sin(math.Pi*x) / (math.Pi * x)
}

func gcd(a, b int) int {
	for b != 0 {
		a, b = b, a%b
	}
	return a
}
