package audiocpp

import (
	"math"
	"testing"
)

// sine is secs seconds of a sine at hz and the given amplitude, ch channels, the second
// channel silent when quiet2 is set.
func sine(rate, ch int, hz, amp, secs float64, quiet2 bool) pcm16 {
	n := int(math.Round(secs * float64(rate)))
	w := pcm16{Rate: rate, Channels: ch, Samples: make([]int16, n*ch)}
	for i := 0; i < n; i++ {
		v := int16(amp * math.Sin(2*math.Pi*hz*float64(i)/float64(rate)))
		for c := 0; c < ch; c++ {
			if c == 1 && quiet2 {
				continue
			}
			w.Samples[i*ch+c] = v
		}
	}
	return w
}

// maxErr is the largest difference between the middle of w and an ideal sine at hz (the
// edges, where the filter runs out of input, are left out).
func maxErr(w pcm16, c int, hz, amp float64) float64 {
	var worst float64
	n := w.frames()
	for i := n / 10; i < n-n/10; i++ {
		want := amp * math.Sin(2*math.Pi*hz*float64(i)/float64(w.Rate))
		if e := math.Abs(float64(w.Samples[i*w.Channels+c]) - want); e > worst {
			worst = e
		}
	}
	return worst
}

func rms(w pcm16) float64 {
	var s float64
	for _, v := range w.Samples {
		s += float64(v) * float64(v)
	}
	return math.Sqrt(s / float64(len(w.Samples)))
}

func TestResamplingKeepsALowToneAndItsLength(t *testing.T) {
	for _, c := range []struct{ from, to int }{{48000, 44100}, {44100, 48000}, {16000, 44100}, {22050, 44100}, {44100, 16000}} {
		in := sine(c.from, 1, 1000, 10000, 1, false)
		out := in.resampled(c.to)
		if out.Rate != c.to || out.Channels != 1 || out.frames() != c.to {
			t.Fatalf("%d -> %d: %d Hz, %d frames", c.from, c.to, out.Rate, out.frames())
		}
		if e := maxErr(out, 0, 1000, 10000); e > 150 {
			t.Errorf("%d -> %d: the tone is off by up to %.0f of 10000", c.from, c.to, e)
		}
	}
}

func TestResamplingDownDropsWhatTheLowerRateCannotHold(t *testing.T) {
	// 10 kHz is above the 8 kHz Nyquist of 16 kHz: it must not come back as an alias.
	hi := sine(44100, 1, 10000, 10000, 1, false).resampled(16000)
	if r := rms(hi); r > 300 {
		t.Errorf("a 10 kHz tone left %.0f rms (was ~7071) after 44.1 -> 16 kHz", r)
	}
	// A 3 kHz tone is kept.
	lo := sine(44100, 1, 3000, 10000, 1, false).resampled(16000)
	if r := rms(lo); r < 6500 || r > 7500 {
		t.Errorf("a 3 kHz tone has %.0f rms after 44.1 -> 16 kHz, want about 7071", r)
	}
}

func TestResamplingKeepsTheChannelsApart(t *testing.T) {
	out := sine(48000, 2, 500, 10000, 0.5, true).resampled(44100)
	if out.Channels != 2 || out.frames() != 22050 {
		t.Fatalf("%d channels, %d frames", out.Channels, out.frames())
	}
	if e := maxErr(out, 0, 500, 10000); e > 150 {
		t.Errorf("left is off by %.0f", e)
	}
	for i := 1; i < len(out.Samples); i += 2 {
		if out.Samples[i] != 0 {
			t.Fatalf("right is not silent at %d: %d", i/2, out.Samples[i])
		}
	}
}

func TestReadPCM16RoundTripsAndRefusesWhatItCannotRead(t *testing.T) {
	w := sine(22050, 2, 440, 5000, 0.1, false)
	back, err := readPCM16(w.bytes())
	if err != nil || back.Rate != 22050 || back.Channels != 2 || len(back.Samples) != len(w.Samples) || back.Samples[100] != w.Samples[100] {
		t.Fatalf("round trip: %v %+v", err, back.Rate)
	}
	// A data chunk longer than the file (a streamed WAV) is cut to what is there.
	b := w.bytes()
	b[40], b[41], b[42], b[43] = 0xff, 0xff, 0xff, 0xff
	if back, err := readPCM16(b); err != nil || len(back.Samples) != len(w.Samples) {
		t.Errorf("streamed header: %v %d", err, len(back.Samples))
	}
	for name, bad := range map[string][]byte{"empty": nil, "text": []byte("not a wave file at all"), "wav8bit": wav8bit(), "no data": w.bytes()[:36]} {
		if _, err := readPCM16(bad); err == nil {
			t.Errorf("%s: no error", name)
		}
	}
}

// BenchmarkResampleSong is four minutes of 48 kHz stereo to 44.1 kHz (what a song uploaded to
// a separation model costs before the model runs).
func BenchmarkResampleSong(b *testing.B) {
	in := sine(48000, 2, 440, 8000, 240, false)
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		_ = in.resampled(44100)
	}
}
