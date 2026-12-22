package gradio

import "testing"

func TestBarkAnswerSaysTheRequestsNamesToo(t *testing.T) {
	m := obj("prompt", "hello", "coarse_prompt", "burn", "semantic_prompt", "voices/a.npz", "history_prompt", "v2/en_speaker_0",
		"history_prompt_npz", "voices/b.npz", "text_temp", 0.7, "seed", "5")
	out := obj("audio", "a", "metadata", m)
	barkAnswerStateNames(out)
	want := map[string]any{"text": "hello", "burn_in_prompt": "burn", "history_prompt_semantic": "voices/a.npz", "history_prompt": "voices/b.npz"}
	for k, v := range want {
		if m.Get(k) != v {
			t.Errorf("%s: %v, want %v", k, m.Get(k), v)
		}
	}
	if m.Get("prompt") != "hello" || m.Get("coarse_prompt") != "burn" || m.Get("semantic_prompt") != "voices/a.npz" || m.Get("history_prompt_npz") != "voices/b.npz" {
		t.Fatalf("the engine's own keys changed: %v", m.OwnKeys())
	}
}

func TestBarkAnswerWithNoVoiceSaysNoPrompt(t *testing.T) {
	m := obj("prompt", "hello", "coarse_prompt", nil, "semantic_prompt", nil, "history_prompt", "None", "history_prompt_npz", nil)
	barkAnswerStateNames(obj("metadata", m))
	for _, k := range []string{"burn_in_prompt", "history_prompt_semantic", "history_prompt"} {
		if m.Get(k) != "" {
			t.Errorf("%s: %v, want an empty string", k, m.Get(k))
		}
	}
	// an answer with no history_prompt_npz keeps the engine's history_prompt, and another shape does not panic
	m = obj("prompt", "x", "history_prompt", "None")
	barkAnswerStateNames(obj("metadata", m))
	if m.Get("history_prompt") != "None" {
		t.Fatalf("history_prompt: %v", m.Get("history_prompt"))
	}
	barkAnswerStateNames("not an object")
	barkAnswerStateNames(obj("metadata", "text"))
}
