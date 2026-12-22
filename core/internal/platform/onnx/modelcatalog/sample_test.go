package modelcatalog

import "testing"

func TestMarkSample(t *testing.T) {
	const amy = piperSampleBase + "en/en_US/amy/low/samples/speaker_0.mp3"
	for name, want := range map[string]string{
		"vits-piper-en_US-amy-low.tar.bz2":      amy,
		"vits-piper-en_US-amy-low-int8.tar.bz2": amy,
		"vits-piper-en_US-amy-low-fp16":         amy,
		"vits-piper-en_US-glados-high.tar.bz2":  "", // not a Piper voice
		"vits-coqui-en-vctk.tar.bz2":            "",
		"kokoro-en-v0_19.tar.bz2":               "",
	} {
		e := Entry{Name: name}
		markSample(&e)
		if e.SampleURL != want {
			t.Errorf("%s: %q, want %q", name, e.SampleURL, want)
		}
	}
}
