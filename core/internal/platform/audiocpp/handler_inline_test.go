package audiocpp

import (
	"encoding/base64"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

// inline asks for the audio in the answer and saves nothing: the MCP tools use it, and whether a
// clip reaches the Outputs history is the host's choice. A fake server answers; no model runs.
func TestTheSpeechRouteCanAnswerWithTheAudioAndSaveNothing(t *testing.T) {
	s, _ := serverFixtureFor(t, "", sfxModel())
	h := NewHandler(s.root, "tok", nil)
	w := speechPost(t, h, map[string]any{"model": "fakesfx", "input": "a door slams", "options": map[string]any{"duration_sec": 1.5}, "inline": true})
	var res InlineResult
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &res) != nil || res.Model != "fakesfx" || res.Seconds < 1.49 || res.Seconds > 1.51 {
		t.Fatalf("HTTP %d %s", w.Code, w.Body.String())
	}
	wav, err := base64.StdEncoding.DecodeString(res.Audio)
	if err != nil || len(wav) < 12 || string(wav[:4]) != "RIFF" || string(wav[8:12]) != "WAVE" {
		t.Fatalf("the audio is not a base64 WAV: %v", err)
	}
	if _, err := os.Stat(filepath.Join(s.root.Dir(), "outputs")); !os.IsNotExist(err) {
		t.Fatalf("inline saved something under outputs/: %v", err)
	}
	// The checks are the same: a bad option is the caller's mistake.
	if w := speechPost(t, h, map[string]any{"model": "fakesfx", "input": "x", "options": map[string]any{"duration_sec": 99}, "inline": true}); w.Code != 400 {
		t.Errorf("a bad option with inline: HTTP %d %s", w.Code, w.Body.String())
	}
	// Without inline the clip is saved as before.
	var saved Result
	w = speechPost(t, h, map[string]any{"model": "fakesfx", "input": "a door slams"})
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &saved) != nil || saved.Wav == "" {
		t.Fatalf("not inline: HTTP %d %s", w.Code, w.Body.String())
	}
}
