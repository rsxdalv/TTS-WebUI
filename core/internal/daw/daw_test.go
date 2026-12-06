package daw

import "testing"

func TestValidProjectID(t *testing.T) {
	for id, want := range map[string]bool{
		"demo-1": true, "p1abc-0123456789ab": true, "0": true,
		"": false, "-a": false, "A": false, "a_b": false, "a.b": false, "a/b": false, "..": false,
		"con": false, "nul": false, "aux": false, "prn": false, "com1": false, "lpt9": false,
		"com10": true, "console": true,
	} {
		if got := ValidProjectID(id); got != want {
			t.Errorf("ValidProjectID(%q) = %v, want %v", id, got, want)
		}
	}
}

func TestValidAudioRef(t *testing.T) {
	for ref, want := range map[string]bool{
		"0123abcd-take.wav": true, "0123abcd-.mp3": true,
		"0123abcd-a..b.wav": false, "../0123abcd-a.wav": false, "0123abcd-a.exe": false, "0123ABCD-a.wav": false, "": false,
	} {
		if got := ValidAudioRef(ref); got != want {
			t.Errorf("ValidAudioRef(%q) = %v, want %v", ref, got, want)
		}
	}
}
