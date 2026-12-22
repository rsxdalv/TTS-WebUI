package audiocpp

import (
	_ "embed"
	"encoding/json"
	"net/url"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/espeak"
)

// models.generated.json is written by core/cmd/audiocpp-models from audio.cpp's own model
// specs and the Hugging Face file listings: every TTS family of audio.cpp's model_specs,
// from audio-cpp/audio.cpp-gguf and from other repositories (community and vendor), each
// package with its repository and commit and its files with URL, size and sha256, plus the
// family's voices, languages, modes, upstream status, licence and commercial use. Every URL,
// size and sha256 is a committed, reviewed line, nothing is resolved at run time, and the
// output has no timestamps, so a rerun with the same arguments changes nothing.
//
// To regenerate, from core/ (needs the network and a few minutes; a rate limit is retried,
// and nothing is written if a request still failed):
//
//	go run ./cmd/audiocpp-models -tag v0.9.9 -rev 3992b70f14da9eea86d85097c0105619177096c2 -tasks tts -third-party -add-family ace_step,bs_roformer,htdemucs,htdemucs_6stems,meanvc2,mel_band_roformer,miocodec,moss_soundeffect,mossformer2,rvc,seed_vc,stable_audio,yue2,tf_gridnet,tone_color_vc,citrinet_asr,moonshine_asr,kroko_asr,samsone,whistle_asr,sense_asr,niagara_asr,owsm,gigaam_asr,granite5asr,canary_asr,haas_asr,parakeet_tdt,nemotron_asr,fun_asr_nano,phonon2_asr,underdog_bark3,crisperwhisper,moss_transcribe_diarize,hviske_asr,qwen3_asr,confucius4_r2t2,hviske_asr_v6,higgs_audio_stt,granite_speech5,owsm_ctc,cohere_asr,voxtral_realtime,index_echo,audio_flamingo,vibevoice_asr,vibevoice_asr_streaming,nemotron_transcribe,cohere_asr2,fluid_speech,dbs,deformer,dialogue_sidon2,ace_music,soulx_singer -also-offer stable_audio_3_small_sfx_q8_0,stable_audio_3_small_music_q8_0,maya1_q8_0,ace_step_turbo_q8_0 -pin-file internal/platform/audiocpp/modelsearch/catalog.json -out internal/platform/audiocpp/models.generated.json
//
// -add-family adds the families the platform runs as sound effects or music (task sfx or
// music, run through audio.cpp's gen route), voice conversion (vc), stem separation (sep) or
// speech to text (asr): each gets a task per package. vibeasr is left out on purpose: audio.cpp
// cannot read the files Microsoft publishes until their tensor type ids are rewritten
// (tools/community_models/convert_vibeasr_gguf.py), which the app does not do. Every family of the file gets its spec's request options
// (the ones a browser can fill: no file paths of the server). -also-offer offers those
// packages besides their family's one default. -pin-file takes the commit of every other repository from an earlier output (here the
// searcher's catalog, so both files agree). Without it each is read at its main branch of
// that day and the commit is written into the file (-pin repo@commit also works). The same
// tool with -all writes modelsearch/catalog.json. A new audio.cpp release means a new tag,
// a new commit, a new pin in pin.go and a read of the diff.
//
//go:embed models.generated.json
var generatedJSON []byte

type genDoc struct {
	Tag      string      `json:"audiocpp_tag"`
	Repo     string      `json:"hf_repo"`
	Revision string      `json:"hf_revision"`
	Families []genFamily `json:"families"`
}

type genFamily struct {
	Family      string       `json:"family"`
	Name        string       `json:"name"`
	Description string       `json:"description"`
	Status      string       `json:"status"`
	Tasks       []string     `json:"tasks"`
	Reference   bool         `json:"reference"`
	RefText     string       `json:"reference_text"`
	Modes       []string     `json:"modes"`
	Languages   []string     `json:"languages"`
	Voices      []string     `json:"voices"`
	License     string       `json:"license"`
	Commercial  string       `json:"commercial_use"`
	Source      string       `json:"weights_source"`
	Options     []Option     `json:"options"`
	Packages    []genPackage `json:"packages"`
}

type genPackage struct {
	ID    string   `json:"id"`
	Name  string   `json:"name"`
	GGUF  string   `json:"gguf"`
	GGUFs []string `json:"ggufs"`
	// Task is "sfx", "music", "vc", "sep" or "asr" for a package the generator was told to add
	// with -add-family; empty for text to speech.
	Task string `json:"task"`
	// Repo and Revision are set when the package is not in the file's own repository:
	// its files are read from that repository at that commit.
	Repo     string    `json:"repo"`
	Revision string    `json:"revision"`
	Files    []genFile `json:"files"`
	Offer    bool      `json:"offer"`
}

type genFile struct {
	Rel    string `json:"rel"`
	Path   string `json:"path"`
	SHA256 string `json:"sha256"`
	Size   int64  `json:"size"`
}

// generatedModels are the packages the generated list offers, except those a hand-written
// model already stands for. At most one package per family is offered (the rule is in
// core/cmd/audiocpp-models; the others stay in the file with why_not and tags), and offered
// does not mean usable: nobody has run most of them. Unlike a hand-written model, a
// generated one streams only if its spec lists that mode, has no pinned sample rate (it is
// read from the audio), takes its voices from the spec and has no load options: a family
// that needs one fails until a hand-written entry adds it.
func generatedModels(hand []Model) []Model {
	out, err := modelsFromJSON(generatedJSON, hand)
	if err != nil {
		panic("audiocpp: models.generated.json: " + err.Error())
	}
	return out
}

// withheld are families that cannot run as shipped, so none of their packages is offered.
// AuK: a package lacks two files the server needs (qwen2.5-omni-3b-bf16.gguf and
// auk-vae-f32.gguf), and with them added the server refuses the CPU backend (cloud
// validation, 2026-12-08).
var withheld = map[string]bool{"auk": true}

func modelsFromJSON(raw []byte, hand []Model) ([]Model, error) {
	var doc genDoc
	if err := json.Unmarshal(raw, &doc); err != nil {
		return nil, err
	}
	taken := map[string]bool{}
	for _, m := range hand {
		taken[m.Source] = true
	}
	var out []Model
	for _, f := range doc.Families {
		if withheld[f.Family] {
			continue
		}
		for _, p := range f.Packages {
			if !p.Offer || taken[p.ID] || p.GGUF == "" {
				continue
			}
			repo := doc.Repo
			if p.Repo != "" {
				repo = p.Repo
			}
			m := Model{
				Package:       "audiocpp_" + p.ID,
				ID:            strings.ReplaceAll(p.ID, "_", "-"),
				Name:          p.Name + " (audio.cpp)",
				Family:        f.Family,
				FamilyName:    f.Name,
				Dir:           p.ID,
				GGUF:          p.GGUF,
				GGUFs:         p.GGUFs,
				Voices:        f.Voices,
				License:       licenseLine(f),
				Description:   f.Description,
				Status:        f.Status,
				Clone:         f.Reference || hasTask(f.Tasks, "clone"),
				ReferenceText: f.RefText,
				Languages:     f.Languages,
				Commercial:    f.Commercial,
				SampleRate:    0, // not in the spec: read from the first clip's header
				Mode:          "offline",
				Verified:      false,
				DefaultVoice:  "",
			}
			if repo != doc.Repo {
				m.Repo = repo
			}
			switch p.Task {
			case "sfx", "music", "vc", "sep", "asr":
				m.Task = p.Task
			}
			// A speech model whose family also transcribes (LFM2.5-Audio, FireRedAudio ...): the
			// same files serve both, as a second entry of the server config (asrID).
			m.AlsoASR = m.Task == "" && hasTask(f.Tasks, "asr")
			m.Options = f.Options // text to speech models have them too (Maya1's instruct)
			if len(f.Voices) > 0 {
				m.DefaultVoice = f.Voices[0]
			}
			for _, md := range f.Modes {
				// Transcription runs the whole recording at once (POST /v1/tasks/run).
				if md == "streaming" && m.Task != "asr" {
					m.Mode = "streaming"
				}
			}
			for _, fl := range p.Files {
				m.Files = append(m.Files, File{Rel: fl.Rel, URL: fileURL(doc, p.Repo, p.Revision, fl.Path), SHA256: fl.SHA256, Size: fl.Size})
			}
			if espeakFamilies[f.Family] {
				m.Espeak = true
				m.License += "; " + espeak.License
			}
			out = append(out, fixups(m, doc))
		}
	}
	return out, nil
}

// codecPackage is the MioCodec package MioTTS decodes its audio with.
const codecPackage = "miocodec_q8_0"

// yue2VAEPackage is the VAE YuE2 decodes its audio with. audio.cpp lists it as a package of
// its own, and its server reads yue2-vae-f16.gguf from the main file's folder.
const yue2VAEPackage = "yue2_vae_f16"

// packageByID is a package of the list, whether or not it is offered.
func packageByID(doc genDoc, id string) (genPackage, bool) {
	for _, f := range doc.Families {
		for _, p := range f.Packages {
			if p.ID == id && p.GGUF != "" {
				return p, true
			}
		}
	}
	return genPackage{}, false
}

// fixups is what some families need that the list's own rules (the first GGUF is the main one,
// a family of the speech list is a speech model, a package is all a model needs) get wrong.
// Both are from audio.cpp 0.9.6's docs/models pages.
//
//   - Kroko's package is the English checkpoint, whatever the family lists.
//   - SoulX-Singer's offered package only converts singing (SVC): the family's description also
//     promises synthesis, which the app does not run.
//   - MiniMax-H3 is a generation model ("--task gen") and the file to pass is dit.gguf, the
//     others being found next to it. Never run: 31 GB.
//   - MioTTS needs a MioCodec model ("miotts.codec_model_path"), which is its own package:
//     it is downloaded into the model's folder and named to the server.
//   - YuE2's package has no VAE: the VAE package's files go into the same folder.
//     Its licence has a permission for creators that audio.cpp's table does not mention
//     (the "License" table of github.com/multimodal-art-projection/YuE).
func fixups(m Model, doc genDoc) Model {
	// first makes main the file the server is given.
	first := func(main string) bool {
		if !contains(m.GGUFs, main) {
			return false
		}
		ordered := []string{main}
		for _, g := range m.GGUFs {
			if g != main {
				ordered = append(ordered, g)
			}
		}
		m.GGUF, m.GGUFs = main, ordered
		return true
	}
	switch m.Family {
	case "kroko_asr":
		m.Languages = []string{"en"}
	case "soulx_singer":
		m.Description = "Singing voice conversion: sings a recording again in the voice of a reference clip. Speech works as input too, but the model is made for singing."
	case "samsone":
		// Kept as speech to text, labelled: in cloud validation it described the clip.
		m.Description = "Describes what is heard rather than writing out the words. " + m.Description
	case "minimax_h3":
		if first("dit.gguf") {
			m.Task = "sfx"
		}
	case "miotts":
		if p, ok := packageByID(doc, codecPackage); ok {
			for _, fl := range p.Files {
				rel := "codec/" + fl.Rel
				m.Files = append(m.Files, File{Rel: rel, URL: fileURL(doc, p.Repo, p.Revision, fl.Path), SHA256: fl.SHA256, Size: fl.Size})
				if fl.Rel == p.GGUF {
					m.GGUFs = []string{m.GGUF, rel}
					m.SessionFiles = map[string]string{"miotts.codec_model_path": rel}
				}
			}
		}
	case "yue2":
		m.License += "; creators may monetize their songs, companies need a licence from the authors"
		p, ok := packageByID(doc, yue2VAEPackage)
		if !ok {
			break
		}
		have := map[string]bool{}
		for _, fl := range m.Files {
			have[fl.Rel] = true
		}
		// The two packages share the config files: only the VAE itself is new.
		for _, fl := range p.Files {
			if !have[fl.Rel] {
				m.Files = append(m.Files, File{Rel: fl.Rel, URL: fileURL(doc, p.Repo, p.Revision, fl.Path), SHA256: fl.SHA256, Size: fl.Size})
			}
		}
		m.GGUFs = []string{m.GGUF, p.GGUF}
	}
	return m
}

// fileURL is a file of a package at its fixed commit: the list's own repository unless the
// package names another.
func fileURL(doc genDoc, repo, revision, path string) string {
	if repo == "" {
		repo, revision = doc.Repo, doc.Revision
	}
	return "https://huggingface.co/" + repo + "/resolve/" + revision + "/" + escapePath(path)
}

func hasTask(tasks []string, t string) bool {
	for _, x := range tasks {
		if x == t {
			return true
		}
	}
	return false
}

func escapePath(p string) string {
	parts := strings.Split(p, "/")
	for i := range parts {
		parts[i] = url.PathEscape(parts[i])
	}
	return strings.Join(parts, "/")
}

func licenseLine(f genFamily) string {
	if f.License == "" {
		return "see audio.cpp's docs/model_licenses.md"
	}
	if f.Commercial == "" {
		return f.License
	}
	return f.License + " (commercial use: " + f.Commercial + ")"
}
