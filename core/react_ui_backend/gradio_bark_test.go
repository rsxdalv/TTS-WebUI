package react_ui_backend

import "testing"

func TestBarkAnswerSaysTheRequestsNamesToo(t *testing.T) {
	m := obj("prompt", "hello", "coarse_prompt", "burn", "semantic_prompt", "voices/a.npz", "history_prompt", "v2/en_speaker_0",
		"history_prompt_npz", "voices/b.npz", "text_temp", 0.7, "seed", "5")
	out := obj("audio", "a", "metadata", m)
	barkAnswerStateNames(out)
	want := map[string]any{"text": "hello", "burn_in_prompt": "burn", "history_prompt_semantic": "voices/a.npz", "history_prompt": "voices/b.npz"}
	for k, v := range want {
		if m.get(k) != v {
			t.Errorf("%s: %v, want %v", k, m.get(k), v)
		}
	}
	if m.get("prompt") != "hello" || m.get("coarse_prompt") != "burn" || m.get("semantic_prompt") != "voices/a.npz" || m.get("history_prompt_npz") != "voices/b.npz" {
		t.Fatalf("the engine's own keys changed: %v", m.ownKeys())
	}
}

func TestBarkAnswerWithNoVoiceSaysNoPrompt(t *testing.T) {
	m := obj("prompt", "hello", "coarse_prompt", nil, "semantic_prompt", nil, "history_prompt", "None", "history_prompt_npz", nil)
	barkAnswerStateNames(obj("metadata", m))
	for _, k := range []string{"burn_in_prompt", "history_prompt_semantic", "history_prompt"} {
		if m.get(k) != "" {
			t.Errorf("%s: %v, want an empty string", k, m.get(k))
		}
	}
	// an answer with no history_prompt_npz keeps the engine's history_prompt, and another shape does not panic
	m = obj("prompt", "x", "history_prompt", "None")
	barkAnswerStateNames(obj("metadata", m))
	if m.get("history_prompt") != "None" {
		t.Fatalf("history_prompt: %v", m.get("history_prompt"))
	}
	barkAnswerStateNames("not an object")
	barkAnswerStateNames(obj("metadata", "text"))
}
