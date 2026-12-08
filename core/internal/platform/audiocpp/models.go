package audiocpp

import "strings"

// File is one file of a model package: where it comes from, what it must hash to
// and where it goes (relative to the model's folder). URL, size and sha256 are fixed in
// the source tree, and model files come from a fixed Hugging Face commit, not main, so a
// file can change only by a reviewed edit.
type File struct {
	Rel    string
	URL    string
	SHA256 string
	Size   int64
}

// Model is one audio.cpp model the catalog offers. Its catalog entry names it by
// package_name and requires the audiocpp platform.
type Model struct {
	Package string // package_name of the catalog entry
	ID      string // the id the server config gives it ("model" in a request)
	Name    string
	Family  string // audio.cpp family
	// FamilyName is the family's name in the generated list ("Piper TTS"); empty for a hand-written model.
	FamilyName string
	Dir        string // models/<Dir>/
	GGUF       string // the GGUF's file name in Dir: the main file, the one the server is given
	// GGUFs are all the model's GGUF files when it has several (the backbone and its
	// codec, speaker encoder, projector ...), GGUF first. The server finds the others
	// next to the main one, so all of them must be in Dir. Empty for a one-file model.
	GGUFs []string
	// Repo is the Hugging Face repository the files come from when it is not the main
	// audio-cpp/audio.cpp-gguf one (another audio-cpp repository, or a community or vendor
	// one). Empty for the main repository. Such files are fetched at a fixed commit and checked
	// like any other, and the catalog card says who hosts them.
	Repo string
	// LoadOptions go to the server with the model (Pocket TTS needs "language").
	LoadOptions map[string]any
	SampleRate  int // of the PCM the server streams (16-bit mono)
	// A model with no built-in Voices takes none: a request that names one is refused.
	Voices       []string
	DefaultVoice string
	License      string
	Files        []File
	// Bundles are zip archives (a Python wheel is one) of which only some members
	// are kept, next to the model's own files.
	Bundles []Bundle
	// Espeak is the folder of the model (holding espeak-ng.dll and espeak-ng-data)
	// that the server gets on its PATH and as ESPEAK_DATA_PATH: audio.cpp loads eSpeak
	// by name (see espeakFamilies and, for Kokoro, handModels).
	Espeak string
	// SessionFiles are session options that name a file of the model (MioTTS's codec): the
	// option's name to the file, relative to the model's folder. The server gets the full path.
	SessionFiles map[string]string

	// Mode is how the server loads the model: "streaming" (the default; a client
	// disconnect stops the run) or "offline" (whole clip, no cancel but stopping the
	// process).
	Mode string
	// Source is the package id (models.generated.json) this hand-written entry stands
	// for, so the generated one is not added twice.
	Source string
	// Verified is true for a model somebody ran in this app. A generated model is installed
	// with its checksums checked and its catalog card says "Not checked in this app": its
	// voices, languages and modes are what audio.cpp's spec says. Of the generated ones only
	// Pocket TTS Small, Piper Lessac Medium, LFM2.5-Audio 1.5B and ZONOS3-Mini have produced a
	// clip (the last two have several GGUF files) and XTTS v2 was only installed, not run with
	// a reference clip. Whether the rest need a load option, a reference clip or eSpeak data
	// they do not get is unknown. No output has been listened to, including whether a cloned
	// voice follows its reference.
	Verified bool
	// Description, Status, Languages and Commercial come from the generated list and
	// make the catalog card.
	Description string
	// Clone is true when the family clones a voice from a reference clip (its spec lists the
	// "clone" task or the "speaker_reference" capability). Some need one (no built-in voices),
	// the rest take one instead of a voice.
	Clone bool
	// ReferenceText is "optional" or "required" when the model takes the transcript of the
	// reference clip, "" when it does not: such a model refuses a request that sends one
	// (XTTS v2 does).
	ReferenceText string
	Status        string
	Languages     []string
	Commercial    string
	// Task is what the model does: "" or "tts" (text to speech: the speech route), "sfx"
	// (sound effects) or "music". The last two are run through audio.cpp's gen route
	// (Server.Generate), take a prompt and Options instead of a voice, and answer a WAV of
	// whatever rate and channels the model makes (MOSS-SoundEffect 48 kHz mono). "vc" (voice
	// conversion) and "sep" (stem separation) take audio in and give audio out: they run through
	// Server.Process (POST process), always offline (see audiotask.go).
	Task string
	// Options are the request options of a model, from its spec: a request may carry only
	// these, with the type and range they say.
	Options []Option
}

// Option is one request option of a model (duration_sec, seed, num_steps, instruct ...),
// as audio.cpp's model spec lists it. Type is "int", "float", "bool", "string" or "enum".
type Option struct {
	Name        string   `json:"name"`
	Type        string   `json:"type"`
	Description string   `json:"description,omitempty"`
	Required    bool     `json:"required,omitempty"`
	Default     any      `json:"default,omitempty"`
	Min         *float64 `json:"min,omitempty"`
	Max         *float64 `json:"max,omitempty"`
	Values      []string `json:"values,omitempty"`
}

// task is the model's task, tts when none is set.
func (m Model) task() string {
	if m.Task == "" {
		return "tts"
	}
	return m.Task
}

// serverTask is the task name audio.cpp's server.json wants: sound effects and music are
// both its "gen" route (docs/models/moss_soundeffect.md: "Task sfx (gen route)",
// stable_audio.md: "--task gen"); speech is "tts"; voice conversion and separation are
// "vc" and "sep" (server README: {"task":"sep"}, tone_color_vc.md: "task":"vc").
func (m Model) serverTask() string {
	switch m.task() {
	case "tts", "vc", "sep":
		return m.task()
	}
	return "gen"
}

// sessionOptions are the session options audio.cpp's server gets for this model on a backend.
// BS-RoFormer's Q8_0 weights give full-scale noise on the Vulkan backend of a GPU with no fp16
// (GTX 1070, run on 2026-12-07: both the server and `audiocpp_cli --backend vulkan` answered
// vocals and instrumental with every sample at plus or minus 1.0); `weight_type=f32` (spec:
// "RoFormer weight storage type") gives the same stems as HTDemucs. The CPU backend was not
// checked, and MelBand-RoFormer needs nothing, so only this family gets it, on Vulkan only.
func (m Model) sessionOptions(backend string) map[string]any {
	if backend == "vulkan" && m.Family == "bs_roformer" {
		return map[string]any{"weight_type": "f32"}
	}
	return nil
}

func (m Model) mode() string {
	// vc and sep run through the plain request route as whole files: always offline.
	if m.Mode == "offline" || m.audioTask() {
		return "offline"
	}
	return "streaming"
}

// Bundle is a pinned zip of which Take is kept.
type Bundle struct {
	Name   string // what the install lines call it
	URL    string
	SHA256 string
	Size   int64
	// Take maps a member (a file, or a folder when it ends in "/") to where it
	// goes in the model's folder.
	Take [][2]string
}

// hf is the Hugging Face repository the packages come from, at a fixed revision
// (read 2026-11-25): a file there can change only by a reviewed edit of this table.
const hf = "https://huggingface.co/audio-cpp/audio.cpp-gguf/resolve/047ec541cc3f7e50c583acd56e0177ae286c4078/"

// handModels are the models somebody ran in this app. They carry what running them showed
// (voices, load options, sample rate, eSpeak), and Source names the generated package each
// one replaces. The sizes and sha256 are the ones Hugging Face lists for each file (the LFS
// object id is the sha256).
var handModels = []Model{
	{
		Package:      "audiocpp_pocket_tts_en",
		ID:           "pocket-tts-en",
		Name:         "Pocket TTS (English, audio.cpp)",
		Family:       "pocket_tts",
		Dir:          "pocket-en-q8",
		GGUF:         "pocket-tts-english-q8_0.gguf",
		LoadOptions:  map[string]any{"language": "english"},
		SampleRate:   24000,
		Voices:       []string{"alba", "cosette", "marius"},
		DefaultVoice: "alba",
		Source:       "pocket_tts_english_q8_0",
		Verified:     true,
		License:      "CC-BY-4.0",
		Files: []File{
			{"pocket-tts-english-q8_0.gguf", hf + "PocketTTS-GGUF/english/pocket-tts-english-q8_0.gguf",
				"3f71cf6a51f93c2f2e554e98970a3f49fb9a98d0c64bed5a815e65be3d2ff588", 127867968},
			{"embeddings/alba.safetensors", hf + "PocketTTS-GGUF/english/embeddings/alba.safetensors",
				"69c32db63ca56843d994f81f343f62e0bf2d73f7e4c9bc73e44bb1110b1d8845", 6194424},
			{"embeddings/cosette.safetensors", hf + "PocketTTS-GGUF/english/embeddings/cosette.safetensors",
				"c4fdc15f5a3a20c44dd0064a37e87d15d25562936e8dbad7e07b9832015a545d", 6194424},
			{"embeddings/marius.safetensors", hf + "PocketTTS-GGUF/english/embeddings/marius.safetensors",
				"04f84efcb77a0547ba582c058db496f7ff4920891d49d37b9950d128422582a8", 6194424},
		},
	},
	{
		// Not run: voices and languages other than one English and one Mandarin voice,
		// the CPU build through the server, cancelling, and removing the model while its
		// eSpeak folder is in use.
		Package:      "audiocpp_kokoro_82m",
		ID:           "kokoro-82m",
		Name:         "Kokoro 82M (audio.cpp)",
		Family:       "kokoro_tts",
		Dir:          "kokoro-82m-q8",
		GGUF:         "kokoro-82m-q8_0.gguf",
		SampleRate:   24000,
		Voices:       kokoroVoices,
		DefaultVoice: "af_heart",
		Source:       "kokoro_82m_q8_0",
		Verified:     true,
		License:      "Apache-2.0 (model); " + espeakLicense,
		Files: []File{
			{"kokoro-82m-q8_0.gguf", hf + "Kokoro-82M-GGUF/kokoro-82m-q8_0.gguf",
				"9a4ca6176460cdc8c7845b804c0bbe85a4791ee3ffff568a3fdadbb708c63f47", 189550976},
		},
		// English, Spanish, French, Hindi, Italian and Portuguese are phonemized by eSpeak NG
		// (espeakBundle). Chinese needs none of it.
		Bundles: []Bundle{espeakBundle},
		Espeak:  "espeak",
	},
}

// espeakBundle is eSpeak NG for Windows, which the audio.cpp release does not ship: its library
// and data come from the espeakng-loader 0.2.4 wheel on PyPI. eSpeak NG is GPL-3.0-or-later: the
// DLL is a separate file the server loads, not linked into anything here, but whoever
// redistributes that folder has the GPL's source obligations.
var espeakBundle = Bundle{
	Name:   "eSpeak NG (espeakng-loader 0.2.4, win_amd64)",
	URL:    "https://files.pythonhosted.org/packages/9d/ed/a3d872fbad4f3a3f3db0e8c31768ab14e77cd77306de16b8b20b1e1df7ea/espeakng_loader-0.2.4-py3-none-win_amd64.whl",
	SHA256: "41f1e08ac9deda2efd1ea9de0b81dab9f5ae3c4b24284f76533d0a7b1dd7abd7",
	Size:   9437292,
	Take: [][2]string{
		{"espeakng_loader/espeak-ng.dll", "espeak/espeak-ng.dll"},
		{"espeakng_loader/espeak-ng-data/", "espeak/espeak-ng-data/"},
	},
}

const espeakLicense = "eSpeak NG GPL-3.0-or-later (phonemizer)"

// espeakFamilies are the families that phonemize with an eSpeak NG library loaded at run time:
// the ones audio.cpp 0.9.6 has an espeak_library_path option for (Kokoro, which has none, is
// hand-written). Piper without it fails with "Could not load eSpeak-ng" and speaks with it
// (run on Windows); the other four were not run.
var espeakFamilies = map[string]bool{"inflect_v2": true, "kitten_tts": true, "piper_tts": true, "sanotts": true, "zipvoice": true}

// withEspeak gives a model of such a family its own copy of eSpeak on Windows. Elsewhere
// audio.cpp looks for the system's eSpeak and the model is left alone.
func withEspeak(m Model, goos string) Model {
	if goos != "windows" || !espeakFamilies[m.Family] {
		return m
	}
	m.Bundles = append(m.Bundles, espeakBundle)
	m.Espeak = "espeak"
	m.License += "; " + espeakLicense
	return m
}

// Models is the hand-written models, then the ones models.generated.json offers
// (generated.go). A hand-written model overrides the generated package it names in
// Source. A model is known by its Package: an entry pasted by hand for a package that is
// not in this list cannot be installed.
var Models = append(append([]Model(nil), handModels...), generatedModels(handModels)...)

// kokoroVoices are the voices of the small Kokoro GGUF that this platform offers.
// The audio.cpp guide lists 54; the five Japanese ones (jf_*, jm_*) are left out
// because Japanese also needs MeCab and UniDic, which only the 889 MiB
// multilingual GGUF carries. The prefix picks the language: af/am American English,
// bf/bm British, ef/em Spanish, ff French, hf/hm Hindi, if/im Italian, pf/pm Brazilian
// Portuguese, zf/zm Mandarin. Voice blends (af_heart+af_bella), which audio.cpp
// supports, are refused: a request names one voice of this list.
var kokoroVoices = []string{
	"af_alloy", "af_aoede", "af_bella", "af_heart", "af_jessica", "af_kore", "af_nicole", "af_nova", "af_river", "af_sarah", "af_sky",
	"am_adam", "am_echo", "am_eric", "am_fenrir", "am_liam", "am_michael", "am_onyx", "am_puck", "am_santa",
	"bf_alice", "bf_emma", "bf_isabella", "bf_lily", "bm_daniel", "bm_fable", "bm_george", "bm_lewis",
	"ef_dora", "em_alex", "em_santa", "ff_siwis", "hf_alpha", "hf_beta", "hm_omega", "hm_psi", "if_sara", "im_nicola",
	"pf_dora", "pm_alex", "pm_santa",
	"zf_xiaobei", "zf_xiaoni", "zf_xiaoxiao", "zf_xiaoyi", "zm_yunjian", "zm_yunxi", "zm_yunxia", "zm_yunyang",
}

// ModelFor is the model of a catalog package name.
func ModelFor(pkg string) (Model, bool) {
	for _, m := range Models {
		if m.Package == pkg {
			return m, true
		}
	}
	return Model{}, false
}

// ModelByID is the model with a server id.
func ModelByID(id string) (Model, bool) {
	for _, m := range Models {
		if m.ID == id {
			return m, true
		}
	}
	return Model{}, false
}

// ModelFiles are the GGUF files of the model, the main one first.
func (m Model) ModelFiles() []string {
	if len(m.GGUFs) > 0 {
		return m.GGUFs
	}
	return []string{m.GGUF}
}

// SizeMB is what the model's files add up to.
func (m Model) SizeMB() int {
	var n int64
	for _, f := range m.Files {
		n += f.Size
	}
	for _, b := range m.Bundles {
		n += b.Size
	}
	return int(n >> 20)
}

// HasVoice reports whether v is one of the model's voices.
func (m Model) HasVoice(v string) bool {
	for _, x := range m.Voices {
		if strings.EqualFold(x, v) {
			return true
		}
	}
	return false
}
