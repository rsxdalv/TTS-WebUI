package audioenc

import (
	"bytes"
	"encoding/binary"
	"errors"
	"io"
	"math"
	"math/rand"
	"testing"

	"github.com/mewkiz/flac"
	"github.com/thesyncim/gopus"
	"github.com/thesyncim/gopus/container/ogg"
)

func noise(n int, seed int64) []int16 {
	r := rand.New(rand.NewSource(seed))
	s := make([]int16, n)
	for i := range s {
		s[i] = int16(r.Intn(65536) - 32768)
	}
	return s
}

func tone(frames, ch, rate int, hz float64) []int16 {
	s := make([]int16, frames*ch)
	for i := 0; i < frames; i++ {
		v := int16(0.5 * 32767 * math.Sin(2*math.Pi*hz*float64(i)/float64(rate)))
		for c := 0; c < ch; c++ {
			s[i*ch+c] = v
		}
	}
	return s
}

// toneSNR fits one sinusoid at hz to ch 0 of s (rate Hz) and returns the ratio
// of the fitted tone's power to everything else, in dB.
func toneSNR(s []int16, ch, rate int, hz float64) float64 {
	n := len(s) / ch
	var sc, ss float64
	for i := 0; i < n; i++ {
		w := 2 * math.Pi * hz * float64(i) / float64(rate)
		x := float64(s[i*ch])
		sc += x * math.Cos(w)
		ss += x * math.Sin(w)
	}
	sc, ss = 2*sc/float64(n), 2*ss/float64(n)
	var fit, res float64
	for i := 0; i < n; i++ {
		w := 2 * math.Pi * hz * float64(i) / float64(rate)
		f := sc*math.Cos(w) + ss*math.Sin(w)
		d := float64(s[i*ch]) - f
		fit += f * f
		res += d * d
	}
	return 10 * math.Log10(fit/res)
}

func TestWAVRoundTrip(t *testing.T) {
	for _, ch := range []int{1, 2} {
		in := Audio{Rate: 24000, Channels: ch, Samples: noise(1001*ch, 1)}
		b, err := Encode(WAV, in)
		if err != nil {
			t.Fatal(err)
		}
		got, err := DecodeWAV(b)
		if err != nil {
			t.Fatal(err)
		}
		if got.Rate != in.Rate || got.Channels != ch || !equal(got.Samples, in.Samples) {
			t.Fatalf("%d ch: round trip changed the audio", ch)
		}
	}
}

func TestDecodeWAVStreamedFloat(t *testing.T) {
	// A streamed WAV (data size 0xFFFFFFFF) with 32-bit float samples, as the
	// speech API produces for some engines.
	b := []byte("RIFF\xff\xff\xff\xffWAVEfmt ")
	b = binary.LittleEndian.AppendUint32(b, 16)
	for _, v := range []any{uint16(3), uint16(1), uint32(24000), uint32(96000), uint16(4), uint16(32)} {
		b, _ = binary.Append(b, binary.LittleEndian, v)
	}
	b = append(b, "data\xff\xff\xff\xff"...)
	for _, f := range []float32{0, 0.5, -0.5, 2} { // 2 is clipped
		b = binary.LittleEndian.AppendUint32(b, math.Float32bits(f))
	}
	a, err := DecodeWAV(b)
	if err != nil {
		t.Fatal(err)
	}
	if !equal(a.Samples, []int16{0, 16384, -16384, 32767}) || a.Rate != 24000 {
		t.Fatalf("got %+v", a)
	}
}

func TestFLACRoundTrip(t *testing.T) {
	for _, ch := range []int{1, 2} {
		for _, frames := range []int{1, 4095, 4096, 4097, 10000} {
			in := Audio{Rate: 22050, Channels: ch, Samples: noise(frames*ch, int64(frames))}
			b, err := Encode(FLAC, in)
			if err != nil {
				t.Fatalf("%d ch %d frames: %v", ch, frames, err)
			}
			stream, err := flac.New(bytes.NewReader(b))
			if err != nil {
				t.Fatal(err)
			}
			if int(stream.Info.SampleRate) != 22050 || int(stream.Info.NChannels) != ch || stream.Info.NSamples != uint64(frames) {
				t.Fatalf("stream info %+v", stream.Info)
			}
			var got []int16
			for {
				f, err := stream.ParseNext()
				if err == io.EOF {
					break
				}
				if err != nil {
					t.Fatalf("%d ch %d frames: %v", ch, frames, err)
				}
				for i := 0; i < int(f.BlockSize); i++ {
					for c := 0; c < ch; c++ {
						got = append(got, int16(f.Subframes[c].Samples[i]))
					}
				}
			}
			if !equal(got, in.Samples) {
				t.Fatalf("%d ch %d frames: FLAC is not lossless", ch, frames)
			}
		}
	}
}

func TestOpusRoundTrip(t *testing.T) {
	// 44100 goes through the resampler, 24000 does not.
	for _, tc := range []struct{ rate, ch int }{{24000, 1}, {44100, 1}, {48000, 2}} {
		const hz = 1000
		frames := tc.rate / 2 // 0.5 s: not a whole number of 20 ms frames at 44100
		frames += 7
		in := Audio{Rate: tc.rate, Channels: tc.ch, Samples: tone(frames, tc.ch, tc.rate, hz)}
		b, err := Encode(Opus, in)
		if err != nil {
			t.Fatal(err)
		}
		r, err := ogg.NewReader(bytes.NewReader(b))
		if err != nil {
			t.Fatal(err)
		}
		if int(r.Channels()) != tc.ch {
			t.Fatalf("%d Hz: %d channels in the header", tc.rate, r.Channels())
		}
		dec, err := gopus.NewDecoder(gopus.DefaultDecoderConfig(48000, tc.ch))
		if err != nil {
			t.Fatal(err)
		}
		var pcm []int16
		var granule uint64
		buf := make([]int16, 5760*tc.ch)
		for {
			p, g, err := r.ReadPacket()
			if err == io.EOF {
				break
			}
			if err != nil {
				t.Fatal(err)
			}
			if g > granule {
				granule = g
			}
			n, err := dec.DecodeInt16(p, buf)
			if err != nil {
				t.Fatal(err)
			}
			pcm = append(pcm, buf[:n*tc.ch]...)
		}
		// Duration is the last granule position minus the pre-skip, and must be
		// the input's length.
		want := (frames*48000 + tc.rate/2) / tc.rate
		if got := int(granule) - int(r.PreSkip()); got != want {
			t.Fatalf("%d Hz: duration %d samples at 48 kHz, want %d", tc.rate, got, want)
		}
		// The tone must survive: skip the pre-skip and judge the middle.
		mid := pcm[(int(r.PreSkip())+4800)*tc.ch : (int(r.PreSkip())+4800+19200)*tc.ch]
		if snr := toneSNR(mid, tc.ch, 48000, hz); snr < 20 {
			t.Fatalf("%d Hz %d ch: decoded tone is only %.1f dB above the rest", tc.rate, tc.ch, snr)
		}
	}
}

func TestResampleKeepsTheTone(t *testing.T) {
	in := tone(44100, 1, 44100, 1000) // 1 s
	out := resample(in, 1, 44100, 48000)
	if len(out) != 48000 {
		t.Fatalf("%d samples out, want 48000", len(out))
	}
	if snr := toneSNR(out[4800:4800+24000], 1, 48000, 1000); snr < 50 {
		t.Fatalf("resampled tone is only %.1f dB above the rest", snr)
	}
	down := resample(tone(96000, 1, 96000, 1000), 1, 96000, 48000)
	if snr := toneSNR(down[4800:4800+24000], 1, 48000, 1000); len(down) != 48000 || snr < 50 {
		t.Fatalf("downsampled: %d samples, %.1f dB", len(down), snr)
	}
}

func TestParseFormat(t *testing.T) {
	for _, s := range []string{"wav", "PCM", " flac ", "opus", "mp3", "AAC"} {
		if _, err := ParseFormat(s); err != nil {
			t.Errorf("%q: %v", s, err)
		}
	}
	// mp3 and aac are ffmpeg's: Encode itself refuses them.
	for _, f := range []Format{MP3, AAC} {
		if _, err := Encode(f, Audio{Rate: 24000, Channels: 1, Samples: make([]int16, 10)}); !errors.Is(err, ErrNotBuiltIn) {
			t.Errorf("%s: %v, want ErrNotBuiltIn", f, err)
		}
	}
	if _, err := ParseFormat("ogg"); err == nil || errors.Is(err, ErrNotBuiltIn) {
		t.Errorf("ogg: %v", err)
	}
	if _, err := Encode(WAV, Audio{Rate: 24000, Channels: 3, Samples: make([]int16, 3)}); err == nil {
		t.Error("3 channels were accepted")
	}
}

func equal(a, b []int16) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}
