package onnx

import "fmt"

// RuntimeVersion is the default engine: the sherpa-onnx release a model runs on
// unless it names another (Model.Engine). Releases are pinned: another one is a
// reviewed change of this file, never "latest".
//
// More than one engine can be installed side by side. v2.x dropped espeak-ng, and
// the Kitten and Piper packages fail there ("No lexicon available", run on
// 2026-11-25), so those stay on v1.x; the model kinds (registry.go) say which engine
// each one is known to run on. Moving them to 2.x needs a lexicon or an external
// phonemizer.
const RuntimeVersion = "v1.13.8"

// runtimeV204 is the engine of the kinds that need an option only v2.0.4 has (w2v-BERT).
const runtimeV204 = "v2.0.4"

// Archive is a downloadable archive and its checksum.
type Archive struct {
	URL    string
	SHA256 string
	Size   int64 // bytes, for the message; 0 = unknown
}

// EngineSpec is one pinned sherpa-onnx release.
type EngineSpec struct {
	Version  string
	Archives map[string]Archive // by "goos/goarch"
}

// engines: the checksum is the digest GitHub lists for the release asset
// (api.github.com/repos/k2-fsa/sherpa-onnx/releases/tags/<version>), read on
// 2026-11-25 (v1.13.8; a download hashed to the same value) and 2026-11-30
// (v2.0.3; not downloaded or run yet: no model kind lists it). Windows x64 only in
// this version; any other OS or architecture is refused with a message.
//
// The pinned archive is the shared-MT one: small, with the MSVC runtime linked in
// (the static archives are far larger). Not verified: that it starts on a machine
// without the MSVC runtime.
var engines = []EngineSpec{
	{Version: "v1.13.8", Archives: map[string]Archive{
		"windows/amd64": {
			URL:    "https://github.com/k2-fsa/sherpa-onnx/releases/download/v1.13.8/sherpa-onnx-v1.13.8-win-x64-shared-MT-Release.tar.bz2",
			SHA256: "6dffdc715a4465b989446a6105265d2cb345e7101591a17d35534b6758f6e8df",
			Size:   24805859,
		},
	}},
	{Version: "v2.0.3", Archives: map[string]Archive{
		"windows/amd64": {
			URL:    "https://github.com/k2-fsa/sherpa-onnx/releases/download/v2.0.3/sherpa-onnx-v2.0.3-win-x64-shared-MT-Release.tar.bz2",
			SHA256: "1d2414ac8921f718ba3188782f80475f525a3d82eeb59cef75ceb9360fbf8182",
			Size:   32180449,
		},
	}},
	{Version: "v2.0.4", Archives: map[string]Archive{
		"windows/amd64": {
			URL:    "https://github.com/k2-fsa/sherpa-onnx/releases/download/v2.0.4/sherpa-onnx-v2.0.4-win-x64-shared-MT-Release.tar.bz2",
			SHA256: "111d4a471e049b65137bef589837f4fdcab4d4732cc4e4a7f2412f16063d41bc",
			Size:   33731595,
		},
		"linux/amd64": {
			URL:    "https://github.com/k2-fsa/sherpa-onnx/releases/download/v2.0.4/sherpa-onnx-v2.0.4-linux-x64-shared.tar.bz2",
			SHA256: "941e4d2617bd6cc7a57c0b5db13d1066cecaf1972c500e885bbfd754d441f4d0",
			Size:   45551496,
		},
	}},
}

// EngineVersions lists the pinned engines.
func EngineVersions() []string {
	var v []string
	for _, e := range engines {
		v = append(v, e.Version)
	}
	return v
}

// EngineArchive is the pinned runtime of one engine for an OS and architecture.
func EngineArchive(version, goos, goarch string) (Archive, error) {
	for _, e := range engines {
		if e.Version != version {
			continue
		}
		if a, ok := e.Archives[goos+"/"+goarch]; ok {
			return a, nil
		}
		return Archive{}, fmt.Errorf("the onnx platform is not available for %s/%s in this version (Windows x64 only)", goos, goarch)
	}
	return Archive{}, fmt.Errorf("sherpa-onnx %s is not a pinned engine", version)
}

// ArchiveFor is the default engine's runtime for an OS and architecture.
func ArchiveFor(goos, goarch string) (Archive, error) {
	return EngineArchive(RuntimeVersion, goos, goarch)
}

// Model is one engine the platform can run: a pinned model archive and how the
// runtime is told to use it.
type Model struct {
	Package string // the catalog entry's package_name
	Dir     string // folder name under platforms/onnx/models (short, Windows paths)
	Title   string
	Kind    string // "kitten", "vits": the registered kind (registry.go)
	// Engine is the sherpa-onnx release the model runs on ("" = RuntimeVersion).
	Engine  string
	Archive Archive
	// Files are paths inside the extracted folder that must exist (the install
	// is refused otherwise).
	Files    []string
	Voices   int // speaker ids 0..Voices-1
	Rate     int // sample rate of the clip, for the message only
	License  string
	Language string
	// User is a model somebody installed from the catalog, not a pinned one: it is
	// described by the entry.json written when it was installed (Layout holds the
	// file names found in its archive).
	User   bool   `json:",omitempty"`
	Layout Layout `json:",omitempty"`
}

// engine is the sherpa-onnx release this model runs on.
func (m Model) engine() string {
	if m.Engine != "" {
		return m.Engine
	}
	return RuntimeVersion
}

// models: the checksum and size are the ones GitHub lists for the asset of the
// k2-fsa/sherpa-onnx `tts-models` release, read on 2026-11-25; a download hashed to
// the same value.
//
// Kitten nano and Kitten-ASR Small Enhanced are pinned (the second is not in a sherpa-onnx release:
// it is on Hugging Face, so it has no listing to be installed from). The release holds hundreds of
// voices and a pin per model does not scale, so the others are installed from the catalog
// (InstallModel). The URL, checksum and size are here, not in the catalog entry
// tts_webui_onnx.kitten_nano (extensions.json, "requires": ["onnx"]), which is
// installed on the Extensions page. platform.Entry has no model field, so a model
// is found by the entry's package_name.
var models = []Model{{
	Package: "tts_webui_onnx.kitten_nano",
	Dir:     "kitten-nano",
	Title:   "Kitten TTS nano 0.8 (ONNX)",
	Kind:    "kitten",
	Archive: Archive{
		URL:    "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kitten-nano-en-v0_8-int8.tar.bz2",
		SHA256: "6fa5be852612ce761094ba74ee6123b4fc4acfefa79bf64dc63acae4a83af2fd",
		Size:   31220690,
	},
	Files:    []string{"model.int8.onnx", "voices.bin", "tokens.txt", "espeak-ng-data"},
	Voices:   8,
	License:  "Apache-2.0 (model and runtime)",
	Language: "en",
}, {
	// Kitten-ASR Small Enhanced, converted to the sherpa-onnx Qwen3-ASR layout and quantized to int8
	// (about 1 GB unpacked). The archive is in the Hugging Face repo of the conversion, at the commit
	// that was downloaded again, checked and run on 2026-12-10 (the checksum and size are the file's:
	// the same as the LFS digest Hugging Face lists). The kind (kind_kitten_asr.go) sends Kitten's prompt.
	Package: "tts_webui_onnx.kitten_asr_small_enhanced",
	Dir:     "kitten-asr-small",
	Title:   "Kitten-ASR Small Enhanced (ONNX int8)",
	Kind:    "asr-kitten",
	Engine:  runtimeV204,
	Archive: Archive{
		URL:    "https://huggingface.co/rsxdalv/kitten-asr-small-enhanced-onnx/resolve/fef54546f90bf63d3056038ddaa6c9507fc3954e/sherpa-onnx-kitten-asr-small-enhanced-int8-2026-12-10.tar.bz2",
		SHA256: "4a1619dd02ece048ef28f3d2a922d751ee5b7e900cf732799e59997f74c733d2",
		Size:   858706562,
	},
	Files:    []string{"conv_frontend.onnx", "encoder.int8.onnx", "decoder.int8.onnx", "tokenizer/vocab.json"},
	Layout:   Layout{roleFrontend: "conv_frontend.onnx", RoleEncoder: "encoder.int8.onnx", RoleDecoder: "decoder.int8.onnx", roleTokenizer: "tokenizer"},
	Rate:     16000,
	License:  "Apache-2.0 (as tagged by KittenML; converted by a third party)",
	Language: "en",
}, {
	// Basic Pitch: the one file of the model, from the v0.4.0 tag of its repository (the same
	// bytes as in the 0.4.0 wheel on PyPI, checked on 2026-12-22). It runs on the ONNX Runtime
	// of the default engine (kind_basic_pitch.go).
	Package: "tts_webui_onnx.basic_pitch",
	Dir:     "basic-pitch",
	Title:   "Basic Pitch (audio to MIDI)",
	Kind:    "basic-pitch",
	Archive: Archive{
		URL:    "https://raw.githubusercontent.com/spotify/basic-pitch/v0.4.0/basic_pitch/saved_models/icassp_2022/nmp.onnx",
		SHA256: "2c3c1d144bfa61ad236e92e169c13535c880469a12a047d4e73451f2c059a0ec",
		Size:   230444,
	},
	Files:   []string{"nmp.onnx"},
	Layout:  Layout{RoleModel: "nmp.onnx"},
	Rate:    22050,
	License: "Apache-2.0 (model; runtime MIT and Apache-2.0)",
}}

// ModelFor finds a pinned model by the catalog entry's package name.
func ModelFor(pkg string) (Model, bool) {
	for _, m := range models {
		if m.Package == pkg {
			return m, true
		}
	}
	return Model{}, false
}

// Models lists the pinned models.
func Models() []Model { return append([]Model(nil), models...) }
