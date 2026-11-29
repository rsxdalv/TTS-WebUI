// Package modelcatalog lists and searches the ONNX TTS models that the
// k2-fsa/sherpa-onnx `tts-models` GitHub release publishes, without a hand
// written list: the release's asset list (name, size, sha256) is fetched live,
// cached, and every asset name is parsed into a family, language, voice and
// precision so it can be filtered.
//
// It is standalone on purpose: nothing here imports the server or the launcher,
// and nothing is pinned. A model is only installable once someone turns an entry
// into a reviewed Model in internal/platform/onnx/pin.go (see PinSnippet).
package modelcatalog

import (
	"regexp"
	"strings"
	"time"
)

// Entry is one downloadable model archive of the release.
type Entry struct {
	Name      string    `json:"name"`      // asset name, e.g. vits-piper-en_US-amy-low.tar.bz2
	Kind      string    `json:"kind"`      // runtime config family: kitten, kokoro, matcha, vits, zipvoice, ...
	Family    string    `json:"family"`    // where the voices come from: piper, mms, coqui, kitten, kokoro, ...
	Variant   string    `json:"variant"`   // kitten: nano/micro/mini
	Version   string    `json:"version"`   // v0_8, v1_1, ...
	Language  string    `json:"language"`  // en, en_US, zh, multi; "" when the name has none
	Voice     string    `json:"voice"`     // piper/coqui voice name
	Quality   string    `json:"quality"`   // piper: x_low, low, medium, high
	Precision string    `json:"precision"` // int8, fp16, fp32; "" = the default of the package
	Size      int64     `json:"size"`      // archive bytes
	SizeMB    float64   `json:"size_mb"`
	SHA256    string    `json:"sha256"` // "" when GitHub lists no digest for the asset
	URL       string    `json:"url"`
	Updated   time.Time `json:"updated"`
	Downloads int       `json:"downloads"`
	// Pinned is set by the server for entries that pin.go already installs.
	Pinned bool `json:"pinned"`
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
	notLang = map[string]bool{"tts": true, "mms": true, "hf": true, "ll": true, "nan": false}
)

// vitsFamilies are the vits-<x>- prefixes that name a voice collection. Every
// one of them runs on the same runtime option (Kind "vits").
var vitsFamilies = map[string]bool{"piper": true, "mms": true, "coqui": true, "mimic3": true, "melo": true}

// IsModelAsset reports whether a release asset is a model archive (the release
// also carries wav samples, a lexicon, espeak-ng-data and an old exe).
func IsModelAsset(name string) bool {
	if !strings.HasSuffix(name, ".tar.bz2") {
		return false
	}
	return name != "espeak-ng-data.tar.bz2"
}

// ParseName reads what the asset name says. It never fails: a name it does not
// know gets family = its first word, so it is still listed and searchable.
func ParseName(asset string) Entry {
	e := Entry{Name: asset}
	base := strings.TrimSuffix(asset, ".tar.bz2")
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
		e.Kind, e.Family = toks[0], toks[0]
		if toks[0] == "pocket" {
			e.Kind, e.Family = "pocket-tts", "pocket-tts"
		}
		e.Language, e.Voice = langAndVoice(toks[1:])
		for _, t := range toks {
			if versionRe.MatchString(t) {
				e.Version = t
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
		if langRe.MatchString(t) && !notLang[t] {
			return t, strings.Join(toks[i+1:], "-")
		}
	}
	return "", ""
}
