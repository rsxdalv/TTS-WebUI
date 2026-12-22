package audiocpp

import (
	"fmt"
	"strconv"
	"strings"
)

// Engine gate: a model whose family only some audio.cpp builds know.
//
// Model.Engine is the first audio.cpp release that has the model's family. A server that is
// given a family it does not know refuses to start, so a model the engine cannot run is never
// put into the server config (installedModels), and a request for it is refused with the
// reason (Speak). Moving the pin (Version) to a release that has the family turns the model on
// with no other change; so does a different engine, such as a build of audio.cpp's main branch
// (Options.Engine).
const (
	// EngineUnreleased is Model.Engine for a family that is in audio.cpp's main branch but in
	// no release yet.
	EngineUnreleased = "unreleased"
	// EngineMain is the engine of a build made from audio.cpp's main branch: it has everything
	// in the main branch, which is more than any release.
	EngineMain = "main"
)

// engineLabel is how a model's need is worded for the user.
func (m Model) engineLabel() string {
	if m.Engine == EngineUnreleased {
		return "an audio.cpp release newer than the ones that exist (the family is only in audio.cpp's main branch so far)"
	}
	return "audio.cpp " + m.Engine + " or newer"
}

// runsOn reports whether an engine ("v0.9.6", or EngineMain) knows the model's family.
func (m Model) runsOn(engine string) bool {
	switch {
	case m.Engine == "" || engine == EngineMain || engine == m.Engine:
		// A release with a suffix (v0.9.8-mr3-acemusic) is its own build: it has the family
		// it names, and the number alone would not say so.
		return true
	case m.Engine == EngineUnreleased:
		return false
	}
	need, ok1 := releaseNumbers(m.Engine)
	have, ok2 := releaseNumbers(engine)
	if !ok1 || !ok2 {
		return false
	}
	for i := range need {
		if have[i] != need[i] {
			return have[i] > need[i]
		}
	}
	return true
}

// releaseNumbers is "v0.9.6" as [0 9 6].
func releaseNumbers(tag string) (n [3]int, ok bool) {
	parts := strings.Split(strings.TrimPrefix(tag, "v"), ".")
	if len(parts) != 3 {
		return n, false
	}
	for i, p := range parts {
		v, err := strconv.Atoi(p)
		if err != nil || v < 0 {
			return n, false
		}
		n[i] = v
	}
	return n, true
}

// engine is the audio.cpp the platform runs: the pinned release, or what Options.Engine says.
func (p *Platform) engine() string {
	if p.engineOverride != "" {
		return p.engineOverride
	}
	return Version
}

// Runnable reports whether the platform's engine knows the model's family.
func (p *Platform) Runnable(m Model) bool { return m.runsOn(p.engine()) }

// EngineNote is why the model cannot run on the platform's engine, "" when it can.
func (p *Platform) EngineNote(m Model) string {
	if p.Runnable(m) {
		return ""
	}
	return fmt.Sprintf("%s needs %s; this app pins audio.cpp %s. Installing the files is allowed, but it cannot run until the app moves to an engine that has it.",
		m.nameOnly(), m.engineLabel(), p.engine())
}

func (m Model) nameOnly() string { return strings.TrimSuffix(m.Name, " (audio.cpp)") }

// accompanies is true for a music model that listens to a track and plays along with it
// (Magenta RealTime 3): its request may carry that track (audio_base64) and a style clip
// (voice_ref), and its text, the style, may be empty (a masked run has none).
func (m Model) accompanies() bool { return m.Family == "magenta_realtime_3" }

func f64(v float64) *float64 { return &v }

// magentaRT3 is Magenta RealTime 3, Q8_0 package. Everything here is read from the family's
// spec in audio.cpp's main branch (model_specs/magenta_realtime_3.json at commit 7d0b898, read
// 2026-12-10: no release has it, the latest, v0.9.8, does not) and from the Hugging Face
// listing of audio-cpp/Magenta-RealTime-3-GGUF at the commit below. Q8_0 (3.6 GB) is offered,
// not the spec's default F16 (5.7 GB): same family, a smaller download and, on a CPU, a faster
// run. The F16 package is in the searcher's catalog.
//
// When a release has the family, regenerate the two lists (core/cmd/audiocpp-models) from that
// tag, delete this entry and the one in modelsearch/catalog.json, and let the generated package
// stand in (Source names it): the Engine gate goes with it.
var magentaRT3 = Model{
	Package:    "audiocpp_magenta_realtime_3_base_q8_0",
	ID:         "magenta-realtime-3-base-q8-0",
	Name:       "Magenta RealTime 3 Base Q8_0 (audio.cpp)",
	Family:     "magenta_realtime_3",
	FamilyName: "Magenta RealTime 3",
	Dir:        "magenta_realtime_3_base_q8_0",
	GGUF:       "magenta-rt3-base-q8_0.gguf",
	Repo:       "audio-cpp/Magenta-RealTime-3-GGUF",
	License:    "CC-BY-4.0 (weights; the code is Apache-2.0)",
	Task:       "music",
	// The server answers the whole clip (tasks/run); nothing is streamed to the browser.
	Mode:        "offline",
	Engine:      "v0.9.8-mr3-acemusic",
	Status:      "supported",
	Languages:   []string{"auto"},
	Commercial:  "Yes",
	Description: "Plays along with a recording: give it a track, a style (words or an example clip) and the part to play, and it returns an instrumental accompaniment. With no track it makes music from the style alone.",
	Files: []File{
		{"magenta-rt3-base-q8_0.gguf",
			"https://huggingface.co/audio-cpp/Magenta-RealTime-3-GGUF/resolve/fb49737d6362de908cd4528406252ca534791cd1/magenta-rt3-base-q8_0.gguf",
			"a2446c79d8dac9d6558a8decefbc7f442008caf31c05ee1a744de0980ae5a429", 3594652384},
	},
	Options: []Option{
		{Name: "duration_sec", Type: "float", Description: "Duration in seconds for masked-input generation only; cannot accompany audio_input.", Min: f64(0.04), Default: 10.0},
		{Name: "temperature", Type: "float", Description: "Sampling temperature; zero selects greedy decoding.", Min: f64(0), Default: 1.0},
		{Name: "top_k", Type: "int", Description: "Sampling candidate limit; zero keeps all 1024 valid codes.", Min: f64(0), Max: f64(1024), Default: 30.0},
		{Name: "seed", Type: "int", Description: "Generation seed.", Min: f64(0), Max: f64(4294967295), Default: 0.0},
		{Name: "guidance_scale", Type: "float", Description: "MusicCoCa style guidance, discretized in steps of 0.2.", Min: f64(-1), Max: f64(4), Default: 1.4},
		{Name: "use_mapper", Type: "bool", Description: "Map text style embeddings into the audio embedding space.", Default: true},
		{Name: "audio_guidance_scale", Type: "float", Description: "Input audio guidance, discretized in steps of 0.1.", Min: f64(0), Max: f64(2), Default: 0.6},
		{Name: "role_guidance_scale", Type: "float", Description: "Target role guidance, discretized in steps of 0.2.", Min: f64(-1), Max: f64(4), Default: 3.6},
		{Name: "target_role", Type: "enum", Description: "Accompaniment instrument role; masked leaves the role unspecified.",
			Values: []string{"masked", "bass", "drums", "other", "bass+drums", "bass+other", "drums+other", "bass+drums+other"}, Default: "masked"},
		{Name: "style_rvq_levels", Type: "int", Description: "Number of MusicCoCa style RVQ levels retained; later levels are masked.", Min: f64(0), Max: f64(12), Default: 6.0},
	},
}
