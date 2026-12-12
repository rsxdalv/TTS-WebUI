package react_ui_backend

// ACE Music v1 Flash: the one-call route of the extension tts_webui_extension.ace_music_flash.
//
// The extension's Gradio endpoint "/ace_music_flash_generate" takes the positional fields of its
// generate_ui and answers [audio file, metadata as a JSON text]. The page sends named fields and omits
// use_random_seed (it settles "random" into a seed itself), so the route says it as false; a seed below 0
// still asks the engine for a random one. The metadata comes back as an object, the shape history items
// keep it in; text that is not JSON stays a string.

func aceMusicFlashGenerate(c *gradioCall, params any) (any, error) {
	f, err := fields(params, "caption", "lyrics", "audio_duration", "seed", "abc", "bpm", "keyscale",
		"timesignature", "audio_format")
	if err != nil {
		return nil, err
	}
	result, err := c.gradioPredict("/ace_music_flash_generate", obj(
		"caption", f["caption"],
		"lyrics", f["lyrics"],
		"audio_duration", f["audio_duration"],
		"seed", f["seed"],
		"use_random_seed", false,
		"abc", f["abc"],
		"bpm", f["bpm"],
		"keyscale", f["keyscale"],
		"timesignature", f["timesignature"],
		"audio_format", f["audio_format"],
	))
	if err != nil {
		return nil, err
	}
	parts, err := destructure(resultData(result), 2)
	if err != nil {
		return nil, err
	}
	return obj("audio", parts[0], "metadata", aceMusicFlashMetadata(parts[1])), nil
}

// aceMusicFlashMetadata reads the metadata text as JSON; anything that does not parse is kept as it came.
func aceMusicFlashMetadata(v any) any {
	s, ok := v.(string)
	if !ok {
		return v
	}
	parsed, err := parseJSON([]byte(s))
	if err != nil {
		return v
	}
	return parsed
}
