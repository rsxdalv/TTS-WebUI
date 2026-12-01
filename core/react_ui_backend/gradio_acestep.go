package react_ui_backend

// aceStepRefAudio settles two fields of an ACE-Step request before it goes to the engine, and returns the reference audio to read.
// The built-in page sends its seed as the manual seeds when it has none of those (manual_seeds || seed.toString()); an extension
// page sends both fields and gets the same. An extension page's audio input holds a local_cache_file ({__type, path}); the
// built-in page sends the address itself.
func aceStepRefAudio(f map[string]any) any {
	if seed, ok := f["seed"].(float64); ok && !isTruthy(f["manual_seeds"]) {
		f["manual_seeds"] = jsToString(seed)
	}
	if o, ok := f["ref_audio_input"].(*gradioObject); ok && o.get("__type") == "local_cache_file" {
		return o.get("path")
	}
	return f["ref_audio_input"]
}
