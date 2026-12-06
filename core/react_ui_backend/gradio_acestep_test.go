package react_ui_backend

import "testing"

func TestAceStepRequestSeedBecomesManualSeedsAndLocalCacheFileIsUnwrapped(t *testing.T) {
	f := map[string]any{"seed": float64(7), "manual_seeds": "", "ref_audio_input": obj("__type", "local_cache_file", "path", "file-input-cache/a.wav")}
	if got := aceStepRefAudio(f); got != "file-input-cache/a.wav" {
		t.Fatalf("ref audio: %v", got)
	}
	if f["manual_seeds"] != "7" {
		t.Fatalf("manual seeds: %v", f["manual_seeds"])
	}
	// manual seeds win; a built-in request has no seed field and an address for the audio
	g := map[string]any{"manual_seeds": "1,2", "ref_audio_input": "/a.wav"}
	if got := aceStepRefAudio(g); got != "/a.wav" || g["manual_seeds"] != "1,2" {
		t.Fatalf("built-in request changed: %v %v", got, g["manual_seeds"])
	}
	h := map[string]any{"seed": float64(0), "manual_seeds": "1,2"}
	aceStepRefAudio(h)
	if h["manual_seeds"] != "1,2" {
		t.Fatalf("manual seeds replaced: %v", h["manual_seeds"])
	}
}
