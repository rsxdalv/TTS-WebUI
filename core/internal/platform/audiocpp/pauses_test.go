package audiocpp

import (
	"context"
	"encoding/binary"
	"strings"
	"testing"
)

func TestSpeakPutsSilenceWhereThePauseTagsAre(t *testing.T) {
	s, _ := serverFixture(t, "")
	// The fake server streams 5 chunks of 1920 samples (0.4 s at 24 kHz) to every request.
	clip, err := s.Speak(context.Background(), SpeakRequest{Model: "fake", Input: "one [pause:500] two [pause:250]"})
	if err != nil {
		t.Fatal(err)
	}
	const speech, half, quarter = 5 * 3840, 2 * 12000, 2 * 6000
	pcm := clip.WAV[44:]
	if len(pcm) != 2*speech+half+quarter || binary.LittleEndian.Uint32(clip.WAV[24:28]) != 24000 {
		t.Fatalf("%d bytes of audio", len(pcm))
	}
	if strings.Trim(string(pcm[speech:speech+half]), "\x00") != "" || strings.Trim(string(pcm[len(pcm)-quarter:]), "\x00") != "" {
		t.Error("the pauses are not silent")
	}
	if want := float64(len(pcm)) / 2 / 24000; clip.Seconds != want {
		t.Errorf("seconds = %v, want %v", clip.Seconds, want)
	}
}

func TestSpeechPartsFollowTheModelsTask(t *testing.T) {
	music := Model{ID: "song", Task: "gen"}
	if music.task() == "tts" {
		t.Skip("the task of a gen model changed")
	}
	if parts, err := music.speechParts("a [pause:500] b"); err != nil || len(parts) != 1 || parts[0].Text != "a [pause:500] b" {
		t.Errorf("a prompt is not cut: %v %v", parts, err)
	}
	vibe := Model{ID: "vv", Family: "vibevoice"}
	if _, err := vibe.speechParts("Speaker 1: hi [pause:100] Speaker 2: yes"); err != nil {
		t.Errorf("a script cut between speakers: %v", err)
	}
	if _, err := vibe.speechParts("Speaker 1: hi [pause:100] and more"); err == nil || !strings.Contains(err.Error(), "its own speaker label") {
		t.Errorf("a stretch without a speaker: %v", err)
	}
	if _, err := vibe.speechParts("[pause:100]"); err == nil {
		t.Error("nothing to speak is refused")
	}
}
