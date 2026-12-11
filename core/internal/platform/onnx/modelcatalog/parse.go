// Package modelcatalog lists and searches ONNX speech and audio models without a
// hand written list: the assets of the k2-fsa/sherpa-onnx model releases on
// GitHub (SherpaReleases) and Hugging Face's onnx-tagged audio models (HFSource).
// The lists are fetched live and cached (Catalog), and a sherpa-onnx asset name
// is parsed into a family, language, voice and precision so it can be filtered.
//
// It does not import the app: the onnx platform mounts it (Platform.CatalogServer)
// and cmd/onnx-models runs it alone. Listing installs nothing: the app installs a
// model on demand from an entry (name, URL, sha256), and Server.Annotate is where the
// app says which engine an entry needs and whether it can run it. PinSnippet is the
// start of a pin.go entry for a model to be curated by hand.
package modelcatalog

import (
	"regexp"
	"strings"
	"time"
)

// Entry is one downloadable model archive of the release.
type Entry struct {
	Name      string    `json:"name"`              // GitHub asset name or Hugging Face repo id
	Origin    string    `json:"origin"`            // "sherpa-onnx" or "huggingface"
	Release   string    `json:"release,omitempty"` // sherpa-onnx release tag
	Task      string    `json:"task"`              // see tasks.go
	Kind      string    `json:"kind"`              // runtime config family (kitten, kokoro, vits, ...); HF: the library
	Family    string    `json:"family"`            // where the voices come from: piper, mms, kitten, ...; HF: the author
	Variant   string    `json:"variant"`           // kitten: nano/micro/mini
	Version   string    `json:"version"`           // v0_8, v1_1, ...
	Language  string    `json:"language"`          // en, en_US, zh, multi; "" when the name has none
	Voice     string    `json:"voice"`             // piper/coqui voice name
	Quality   string    `json:"quality"`           // piper: x_low, low, medium, high
	Precision string    `json:"precision"`         // int8, fp16, fp32; "" = the default of the package
	License   string    `json:"license"`           // Hugging Face: from the license: tag; sherpa-onnx: not listed ("")
	Size      int64     `json:"size"`              // archive bytes; 0 = unknown (a Hugging Face repo has many files: see /files)
	SizeMB    float64   `json:"size_mb"`
	SHA256    string    `json:"sha256"` // "" when the source lists none
	URL       string    `json:"url"`    // the download (sherpa-onnx) or the repo page (Hugging Face)
	Updated   time.Time `json:"updated"`
	Downloads int       `json:"downloads"`
	Likes     int       `json:"likes"`
	Tags      []string  `json:"tags,omitempty"`
	// Pinned is set by the server for entries that pin.go already installs.
	Pinned bool `json:"pinned"`
	// Set by Server.Annotate (the app knows what its engines can run; the catalog
	// does not): the id the model has once installed, the engine it needs, and
	// whether it can be installed and run here, or why not.
	Package  string `json:"package,omitempty"`
	Shape    string `json:"shape,omitempty"` // what it takes and gives, for a model the app knows
	Engine   string `json:"engine,omitempty"`
	Runnable bool   `json:"runnable"`
	RunNote  string `json:"run_note,omitempty"`
	// Set by describeName (names.go): the name for people; the key that entries
	// which are builds of one model share; and what tells this build from the
	// others of its stack.
	Title        string `json:"title"`
	StackKey     string `json:"stack_key"`
	VariantLabel string `json:"variant_label,omitempty"`
	// What a person picks a speech model by, and what the page's detail view
	// shows. Each is set by the file named; "" / false / 0 = not known.
	Languages     []string `json:"languages,omitempty"`      // normalized codes, every one the model speaks (language.go)
	Multilingual  bool     `json:"multilingual,omitempty"`   // more than one language, listed or not (language.go)
	Streaming     bool     `json:"streaming,omitempty"`      // streaming.go
	LicenseSource string   `json:"license_source,omitempty"` // where a License the source did not list came from (the app's licenses.go)
	SampleURL     string   `json:"sample_url,omitempty"`     // audio of the model speaking (sample.go)
	SampleRate    int      `json:"sample_rate,omitempty"`    // Hz (samplerate.go)
	// Variants is set by stackEntries (stack.go) on the entry that stands for a
	// stack of two or more: all its builds, itself included.
	Variants []Entry `json:"variants,omitempty"`
}

// LangBase is the language without the region: en_US -> en.
func (e Entry) LangBase() string {
	l, _, _ := strings.Cut(strings.ToLower(e.Language), "_")
	return l
}

var (
	qualities  = map[string]bool{"x_low": true, "low": true, "medium": true, "high": true}
	precisions = map[string]bool{"int8": true, "fp16": true, "fp32": true}
	langRe     = regexp.MustCompile(`^[a-z]{2,3}(_[A-Za-z]{2,4})?$`)
	versionRe  = regexp.MustCompile(`^v\d+(_\d+)*$`)
	// words that look like a language code but are not one
	notLang = map[string]bool{"tts": true, "mms": true, "hf": true, "ll": true, "ctc": true, "tdt": true, "vad": true, "ced": true, "aed": true, "ssl": true,
		"asr": true, "kws": true, "ljs": true, "tdt_ctc": true,
		"cv":  true, // Common Voice, a dataset
		"ct":  true, // CT-Transformer
		"red": true, // FireRed
		"one": true, // T-One
	}
)

// vitsFamilies are the vits-<x>- prefixes that name a voice collection. Every
// one of them runs on the same runtime option (Kind "vits").
var vitsFamilies = map[string]bool{"piper": true, "mms": true, "coqui": true, "mimic3": true, "melo": true}

// hardwareRe marks builds for one chip's accelerator (Rockchip, Ascend, Qualcomm,
// Axera, SpacemiT): none of them runs on the CPU runtime.
var hardwareRe = regexp.MustCompile(`rk3\d|ascend|qnn|ax6\d|axera|spacemit`)

// IsModelAsset reports whether a release asset is a model file this catalog
// lists: an archive or a bare .onnx (the releases also carry wav samples,
// lexicons, espeak-ng-data, checksums, an old exe and hardware-specific files).
// Hardware-only builds and the *-tn text normalisation archives are left out.
func IsModelAsset(name string) bool {
	if name == "espeak-ng-data.tar.bz2" || strings.HasSuffix(name, "-tn.tar.bz2") || strings.HasSuffix(name, "-test-wavs.tar.bz2") ||
		strings.HasPrefix(name, "librknnrt") || hardwareRe.MatchString(name) {
		return false
	}
	return strings.HasSuffix(name, ".tar.bz2") || strings.HasSuffix(name, ".onnx")
}

// NewEntry is the entry of a sherpa-onnx release asset, from its name alone.
func NewEntry(release, asset string) Entry {
	e := ParseName(asset)
	e.Origin, e.Release = "sherpa-onnx", release
	e.Task = taskOfAsset(TaskOfTag(release), asset)
	return e
}

// ParseName reads what the asset name says. It never fails: a name it does not
// know gets family = its first word, so it is still listed and searchable.
func ParseName(asset string) Entry {
	e := Entry{Name: asset}
	base := strings.TrimSuffix(strings.TrimSuffix(asset, ".tar.bz2"), ".onnx")
	base = strings.TrimPrefix(base, "sherpa-onnx-")
	toks := strings.Split(base, "-")

	// precision is a token anywhere; take it out so the rest has a fixed shape
	rest := toks[:0:0]
	for _, t := range toks {
		if precisions[t] {
			e.Precision = t
			continue
		}
		rest = append(rest, t)
	}
	toks = rest
	if len(toks) == 0 {
		return e
	}

	switch toks[0] {
	case "kitten":
		e.Kind, e.Family = "kitten", "kitten"
		if len(toks) > 1 {
			e.Variant = toks[1]
		}
		if len(toks) > 2 {
			e.Language = toks[2]
		}
		for _, t := range toks {
			if versionRe.MatchString(t) {
				e.Version = t
			}
		}
	case "kokoro":
		e.Kind, e.Family = "kokoro", "kokoro"
		for _, t := range toks[1:] {
			switch {
			case versionRe.MatchString(t):
				e.Version = t
			case t == "multi":
				e.Language = "multi"
			case t == "en" && e.Language == "":
				e.Language = "en"
			}
		}
	case "matcha":
		e.Kind, e.Family = "matcha", "matcha"
		e.Language, e.Voice = langAndVoice(toks[1:])
	case "vits":
		e.Kind, e.Family = "vits", "vits"
		if len(toks) > 1 && vitsFamilies[toks[1]] {
			e.Family = toks[1]
		}
		switch e.Family {
		case "piper":
			parsePiper(&e, toks[2:])
		case "mms":
			if len(toks) > 2 {
				e.Language = toks[2]
			}
		default:
			skip := 1
			if e.Family != "vits" {
				skip = 2
			}
			e.Language, e.Voice = langAndVoice(toks[skip:])
		}
	default:
		// the other tasks: family is the first word, two for the big prefixes
		// (streaming-zipformer, nemo-parakeet); a bare file name like
		// silero_vad_v5 gives its first underscore part.
		fam, n := strings.Split(toks[0], "_")[0], 1
		if (toks[0] == "streaming" || toks[0] == "nemo" || toks[0] == "nemotron") && len(toks) > 1 {
			fam, n = toks[0]+"-"+strings.Split(toks[1], "_")[0], 2
		}
		e.Kind, e.Family = fam, fam
		if toks[0] == "pocket" {
			e.Kind, e.Family = "pocket-tts", "pocket-tts"
		}
		e.Language, e.Voice = langAndVoice(toks[n:])
		for _, t := range toks {
			if versionRe.MatchString(t) {
				e.Version = t
			}
			if strings.HasSuffix(t, ".en") && e.Language == "" { // whisper-tiny.en
				e.Language = "en"
			}
		}
	}
	return e
}

// parsePiper reads <lang>-<voice...>-<quality>.
func parsePiper(e *Entry, toks []string) {
	if len(toks) == 0 {
		return
	}
	e.Language = toks[0]
	toks = toks[1:]
	if n := len(toks); n > 0 && qualities[toks[n-1]] {
		e.Quality = toks[n-1]
		toks = toks[:n-1]
	}
	e.Voice = strings.Join(toks, "-")
}

// langAndVoice takes the first language-looking token and what follows it.
func langAndVoice(toks []string) (lang, voice string) {
	for i, t := range toks {
		if t == "am" && i > 0 && toks[i-1] == "giga" { // GigaAM, not Amharic
			continue
		}
		if langRe.MatchString(t) && !notLang[t] {
			return t, strings.Join(toks[i+1:], "-")
		}
	}
	return "", ""
}
