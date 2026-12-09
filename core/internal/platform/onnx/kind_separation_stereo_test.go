package onnx

import (
	"encoding/binary"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/audiocpp"
)

// Spleeter reads the second channel, so a mono upload must reach it as stereo.
func TestSeparationGetsStereoFromAMonoClip(t *testing.T) {
	k, ok := registry["separation"]
	if !ok || !k.Stereo {
		t.Fatal("the separation kind asks for stereo")
	}
	mono := []byte{}
	for _, v := range []int16{100, -200, 300, -400} {
		mono = binary.LittleEndian.AppendUint16(mono, uint16(v))
	}
	hdr := []byte("RIFF\x00\x00\x00\x00WAVEfmt \x10\x00\x00\x00\x01\x00\x01\x00\x80\x3e\x00\x00\x00\x7d\x00\x00\x02\x00\x10\x00data")
	hdr = binary.LittleEndian.AppendUint32(hdr, uint32(len(mono)))
	wav := append(hdr, mono...)
	binary.LittleEndian.PutUint32(wav[4:], uint32(len(wav)-8))
	in := RunInput{Dir: t.TempDir()}
	got, err := prepare(k, Request{Audio: wav}, &in)
	if err != nil {
		t.Fatal(err)
	}
	if ch := binary.LittleEndian.Uint16(got[22:]); ch != 2 {
		t.Errorf("the program gets %d channels", ch)
	}
	if _, _, err := audiocpp.ConvertWAVStereo(got, 0); err != nil {
		t.Error(err)
	}
}
