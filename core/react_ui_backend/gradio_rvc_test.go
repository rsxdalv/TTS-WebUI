package react_ui_backend

import "testing"

func TestRvcAudioTakesALocalCacheFileOrAnAddress(t *testing.T) {
	if got := rvcAudio(obj("__type", "local_cache_file", "path", "file-input-cache/a.wav")); got != "file-input-cache/a.wav" {
		t.Fatalf("local cache file: %v", got)
	}
	if got := rvcAudio("/a.wav"); got != "/a.wav" {
		t.Fatalf("address: %v", got)
	}
}

func TestRvcAnswerSaysTheRequestsNamesToo(t *testing.T) {
	m := obj("f0up_key", "3", "f0method", "rmvpe", "index_path", "logs/v.index", "model_path", "v.pth", "index_rate", 0.5, "filter_radius", float64(3),
		"resample_sr", float64(0), "rms_mix_rate", 0.25, "protect", 0.33, "is_half", false, "device", "cpu")
	out := obj("audio", "a", "metadata", m)
	rvcAnswerStateNames(out)
	want := map[string]any{"pitch_up_key": "3", "pitch_collection_method": "rmvpe", "index": "logs/v", "model": "v", "search_feature_ratio": 0.5,
		"filter_radius_pitch": float64(3), "resample_sample_rate": float64(0), "voice_envelope_normalizaiton": 0.25, "protect_breath_sounds": 0.33, "use_half_precision_model": false}
	for k, v := range want {
		if m.get(k) != v {
			t.Errorf("%s: %v, want %v", k, m.get(k), v)
		}
	}
	if m.get("f0up_key") != "3" || m.get("index_path") != "logs/v.index" || m.get("model_path") != "v.pth" {
		t.Fatalf("the engine's own keys changed: %v", m.ownKeys())
	}
	rvcAnswerStateNames("not an object") // no panic on another shape
}
