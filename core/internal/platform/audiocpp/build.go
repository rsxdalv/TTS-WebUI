package audiocpp

import "strings"

// What a model is a build of. The menu lists each model of the catalog once, with the ways to run it under it
// (Python, audio.cpp, ONNX ...); audio.cpp is one more way, so it says which model it runs. A model joins, in this order:
//   - the Python model it is a build of (Of), when the menu has it (most people have not installed it, so the menu
//     often does not);
//   - else the group of its family: every model of a family is one entry. The group is derived from the family's name
//     (groupID), so a new family needs no line here, and it is the id the other native platforms (ONNX) use for the same
//     model line, so they land in the same entry;
//   - else an entry of its own.
//
// familyBuilds only has what the name cannot say: the Python model, and families that are one line of models under
// another name. GET status reports the result per model, so the frontend keeps no table of audio.cpp families
// (frontend/src/functions/platformBuilds.ts joins them).
type buildInfo struct {
	// Of is the extension package (the catalog's Python model) the family is another build of; "" = none.
	Of string
	// Group and GroupTitle fold the models of one family into one entry ("pocket-tts", "Pocket TTS"); the group id is
	// also the id of its About page, when it has one. Empty = derived from the family.
	Group, GroupTitle string
}

var familyBuilds = map[string]buildInfo{
	"kokoro_tts":       {Of: "tts_webui_extension.kokoro"},
	"chatterbox":       {Of: "tts_webui_extension.chatterbox"},
	"chatterbox_turbo": {Of: "tts_webui_extension.chatterbox", Group: "chatterbox", GroupTitle: "Chatterbox"},
	// The titles are the model line's, which the ONNX platform calls the same ("Kitten", not "KittenTTS Mini 0.8").
	"kitten_tts":       {Of: "tts_webui_extension.kitten_tts", GroupTitle: "Kitten"},
	"piper_tts":        {Of: "tts_webui_extension.piper_tts", GroupTitle: "Piper"},
	"cosyvoice3":       {Of: "tts_webui_extension.cosyvoice"},
	"voxcpm1":          {Of: "tts_webui_extension.vox_cpm", Group: "voxcpm", GroupTitle: "VoxCPM"},
	"voxcpm2":          {Of: "tts_webui_extension.vox_cpm", Group: "voxcpm", GroupTitle: "VoxCPM"},
	"pocket_tts":       {Group: "pocket-tts", GroupTitle: "Pocket TTS"},
	"pocket_tts_small": {Group: "pocket-tts", GroupTitle: "Pocket TTS"},
}

// groupID is the group a family is by default: its name without a trailing "_tts", with dashes ("piper_tts" is
// "piper", "f5_tts" is "f5", "moss_tts_local" stays "moss-tts-local").
func groupID(family string) string {
	return strings.ReplaceAll(strings.TrimSuffix(family, "_tts"), "_", "-")
}

func (m Model) build() buildInfo {
	b := familyBuilds[m.Family]
	if m.Family == "" {
		return b
	}
	if b.Group == "" {
		b.Group = groupID(m.Family)
	}
	if b.GroupTitle == "" {
		b.GroupTitle = m.FamilyName
		if b.GroupTitle == "" {
			b.GroupTitle = strings.TrimSuffix(m.Name, " (audio.cpp)")
		}
	}
	return b
}

// variantLabels are the short names of the models whose catalog name is too long for a menu, by model id
// ("audio.cpp · English q8" under Pocket TTS). A model not listed is named by its catalog name.
var variantLabels = map[string]string{
	"pocket-tts-en":                         "English q8",
	"pocket-tts-small-english-18m-refl-f32": "Small 18M (experimental)",
	"piper-lessac-medium-orig":              "Lessac medium",
}

func (m Model) variantLabel() string { return variantLabels[m.ID] }
