package onnx

import (
	"slices"
	"testing"
)

func TestSenseVoiceMatches(t *testing.T) {
	k := senseVoiceKind(t)
	var got []string
	for _, e := range snapshotEntries(t) {
		if slices.Contains(k.Releases, e.Release) && k.Match(e) {
			got = append(got, e.Name)
		}
	}
	// the committed lists hold six (the brief's "8" counted two that are not listed)
	if len(got) != 6 {
		t.Errorf("sense-voice matches %d assets, want 6: %v", len(got), got)
	}
	t.Logf("sense-voice matches %d: %v", len(got), got)
}

func TestSenseVoiceArgs(t *testing.T) {
	k := senseVoiceKind(t)
	l := Layout{RoleModel: "model.int8.onnx", RoleTokens: "tokens.txt"}
	if a := k.RunArgs(l, RunInput{Wav: "in.wav", Options: map[string]string{"language": "en", "itn": "true"}}); !slices.Equal(a, []string{"--sense-voice-language=en", "--sense-voice-use-itn=true", "in.wav"}) {
		t.Errorf("RunArgs = %v", a)
	}
}

func senseVoiceKind(t *testing.T) Kind {
	t.Helper()
	for _, k := range Kinds() {
		if k.Name == "sense-voice" {
			return k
		}
	}
	t.Fatal("sense-voice is not registered")
	return Kind{}
}
