package gradio

import "github.com/rsxdalv/TTS-WebUI/core/react_ui_backend/jsjson"

// barkAnswerStateNames: the engine's answer names the prompt, the burn-in text and the voices one way (prompt, coarse_prompt,
// semantic_prompt, history_prompt_npz) and the request another (text, burn_in_prompt, history_prompt_semantic, history_prompt).
// The built-in page translates the answer by hand when you use a history item's parameters (data/getBarkFuncs.tsx); a page of
// the page format copies the metadata keys that are its own settings, so the answer says the request's names too.
//
// The engine's own keys stay, with one exception: `history_prompt` is the request's name for the voice file the answer calls
// `history_prompt_npz`, and the built-in page uses that one, so `history_prompt` takes its value. A voice the engine did not
// report (null, or absent) becomes "", which the Bark page's voice menus read as "No prompt".
func barkAnswerStateNames(out any) {
	o, ok := out.(*jsjson.Object)
	if !ok {
		return
	}
	m, ok := o.Get("metadata").(*jsjson.Object)
	if !ok {
		return
	}
	text := func(v any) any {
		if s, ok := v.(string); ok {
			return s
		}
		return ""
	}
	alias := func(to, from string) {
		if m.Has(from) && !m.Has(to) {
			m.Set(to, text(m.Get(from)))
		}
	}
	alias("text", "prompt")
	alias("burn_in_prompt", "coarse_prompt")
	alias("history_prompt_semantic", "semantic_prompt")
	if m.Has("history_prompt_npz") {
		m.Set("history_prompt", text(m.Get("history_prompt_npz")))
	}
}
