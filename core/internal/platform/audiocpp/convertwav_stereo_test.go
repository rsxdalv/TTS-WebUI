package audiocpp

import (
	"slices"
	"testing"
)

func TestConvertWAVStereo(t *testing.T) {
	read := func(b []byte) pcm16 {
		w, err := readPCM16(b)
		if err != nil {
			t.Fatal(err)
		}
		return w
	}
	mono := pcm16{Rate: 16000, Channels: 1, Samples: []int16{1, 2, 3}}.bytes()
	out, secs, err := ConvertWAVStereo(mono, 0)
	if w := read(out); err != nil || w.Channels != 2 || !slices.Equal(w.Samples, []int16{1, 1, 2, 2, 3, 3}) || secs <= 0 {
		t.Errorf("mono is copied to both channels: %+v %v", w, err)
	}
	st := pcm16{Rate: 16000, Channels: 2, Samples: []int16{1, 2, 3, 4}}.bytes()
	if out, _, err = ConvertWAVStereo(st, 0); err != nil || !slices.Equal(read(out).Samples, []int16{1, 2, 3, 4}) {
		t.Errorf("stereo is left alone: %v", err)
	}
	three := pcm16{Rate: 16000, Channels: 3, Samples: []int16{1, 2, 9, 3, 4, 9}}.bytes()
	if out, _, err = ConvertWAVStereo(three, 0); err != nil || !slices.Equal(read(out).Samples, []int16{1, 2, 3, 4}) {
		t.Errorf("more than two keep the first two: %v", err)
	}
	if _, _, err = ConvertWAVStereo(pcm16{Rate: 16000, Channels: 1}.bytes(), 0); err == nil {
		t.Error("an empty clip was accepted")
	}
}
