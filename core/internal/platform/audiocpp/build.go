package audiocpp

// What a model is a build of. The menu lists each model of the catalog once, with the ways to run it under it
// (Python, audio.cpp, ONNX ...); audio.cpp is one more way, so it says which model it runs. This is the one place
// that knows: a new family is a line here, and the frontend does not change.
type buildInfo struct {
	// Of is the extension package (the catalog's Python model) the family is another build of; "" = none.
	Of string
	// Group and GroupTitle fold the models of one family that has no Python build into one entry
	// ("pocket-tts", "Pocket TTS"); the group id is also the id of its About page, when it has one.
	Group, GroupTitle string
}

var familyBuilds = map[string]buildInfo{
	"kokoro_tts":       {Of: "tts_webui_extension.kokoro"},
	"chatterbox":       {Of: "tts_webui_extension.chatterbox"},
	"chatterbox_turbo": {Of: "tts_webui_extension.chatterbox"},
	"kitten_tts":       {Of: "tts_webui_extension.kitten_tts"},
	"piper_tts":        {Of: "tts_webui_extension.piper_tts"},
	"cosyvoice3":       {Of: "tts_webui_extension.cosyvoice"},
	"voxcpm1":          {Of: "tts_webui_extension.vox_cpm"},
	"voxcpm2":          {Of: "tts_webui_extension.vox_cpm"},
	"pocket_tts":       {Group: "pocket-tts", GroupTitle: "Pocket TTS"},
	"pocket_tts_small": {Group: "pocket-tts", GroupTitle: "Pocket TTS"},
}

func (m Model) build() buildInfo { return familyBuilds[m.Family] }

// variantLabels are the short names of the models whose catalog name is too long for a menu, by model id
// ("audio.cpp · English q8" under Pocket TTS). A model not listed is named by its catalog name.
var variantLabels = map[string]string{
	"pocket-tts-en":                         "English q8",
	"pocket-tts-small-english-18m-refl-f32": "Small 18M (experimental)",
}

func (m Model) variantLabel() string { return variantLabels[m.ID] }
