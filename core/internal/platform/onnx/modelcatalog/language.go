package modelcatalog

import (
	"regexp"
	"slices"
	"strings"
)

// threeLetter are the three-letter codes some asset names use for a language the
// others name with two, so that asking for either finds both.
var threeLetter = map[string]string{
	"deu": "de", "eng": "en", "fra": "fr", "rus": "ru", "spa": "es", "tha": "th", "ukr": "uk",
}

// moreLanguageNames are the names languageNames does not list that can still be
// typed into the language filter.
var moreLanguageNames = map[string]string{
	"afrikaans": "af", "albanian": "sq", "amharic": "am", "basque": "eu", "belarusian": "be",
	"bengali": "bn", "cantonese": "yue", "croatian": "hr", "estonian": "et", "farsi": "fa",
	"galician": "gl", "gujarati": "gu", "hebrew": "he", "irish": "ga", "kannada": "kn",
	"kurdish": "ku", "lithuanian": "lt", "luxembourgish": "lb", "malay": "ms", "malayalam": "ml",
	"maltese": "mt", "mandarin": "zh", "marathi": "mr", "min nan": "nan", "multilingual": "multi",
	"multiple languages": "multi", "nepali": "ne", "punjabi": "pa", "tamil": "ta", "telugu": "te",
	"thai": "th", "tswana": "tn", "urdu": "ur", "wu chinese": "wu",
}

func shortCode(code string) string {
	if two, ok := threeLetter[code]; ok {
		return two
	}
	return code
}

// askedLanguages are the codes a text without a region stands for: a name
// ("german"), the start of one while it is being typed ("germ"), or a code.
func askedLanguages(want string) []string {
	for _, names := range []map[string]string{languageNames, moreLanguageNames} {
		if code, ok := names[want]; ok {
			return []string{code}
		}
	}
	codes := []string{shortCode(want)}
	if len(want) < 3 {
		return codes
	}
	for _, names := range []map[string]string{languageNames, moreLanguageNames} {
		for name, code := range names {
			if strings.HasPrefix(name, want) {
				codes = append(codes, code)
			}
		}
	}
	return codes
}

// nameCodes are the words of a sherpa-onnx asset name that mean a language.
// Only lower case counts: the ES of es_ES is a region. "am" is not here (GigaAM
// is not Amharic).
var nameCodes = func() map[string]string {
	m := map[string]string{
		"english": "en", "chinese": "zh", "cantonese": "yue", "russian": "ru", "korean": "ko",
		"thai": "th", "vietnamese": "vi", "arabic": "ar",
	}
	for _, c := range strings.Fields("af ar be bg bn ca cs cy da de el en es et eu fa fi fr ga gl gu he hi hr hu id is it ja ka kk ko lt lv mt ne nl no pl pt ro ru sk sl sq sr sv sw th tn tr uk vi wu yue zh") {
		m[c] = c
	}
	return m
}()

var (
	// a name that says it speaks several languages; a bare "multi" does not
	// (multi-zh-hans is many datasets of one language, bn-multi many speakers)
	multiNameRe = regexp.MustCompile(`(^|[-_])(multi[-_]lang|multilingual|bilingual|trilingual|\d+[-_](lang|languages))($|[-_.])`)
	// the Whisper exports of OpenAI's multilingual models: the English-only ones
	// end in .en, and distilled or fine-tuned ones are left unsaid
	multiWhisperRe = regexp.MustCompile(`^sherpa-onnx-whisper-(tiny|base|small|medium|large(-v\d)?|turbo)(-int8|-fp16)?(\.tar\.bz2)?$`)
	nameSplitRe    = regexp.MustCompile(`[-_.]`)
)

// listedLanguages are the languages a sherpa-onnx name spells out. Two or more
// in a row are a list (zh-en-ja-ko-yue, ar_en_id); a single one counts only when
// the entry has no Language of its own.
func listedLanguages(name string, single bool) []string {
	// "sv" in a 3D-Speaker name is speaker verification, not Swedish; "hr" in a
	// DPDFNet name is high resolution, not Croatian.
	if strings.HasPrefix(name, "3dspeaker") {
		name = strings.ReplaceAll(name, "_sv_", "_")
	}
	if strings.HasPrefix(name, "dpdfnet") {
		return nil
	}
	var found, run []string
	flush := func() {
		if len(run) > 1 || (single && len(run) == 1) {
			found = append(found, run...)
		}
		run = nil
	}
	for _, w := range nameSplitRe.Split(name, -1) {
		if c, ok := nameCodes[w]; ok {
			run = append(run, c)
		} else {
			flush()
		}
	}
	flush()
	return found
}

// languagesOf is every language the entry speaks, as codes without a region
// (en_US -> en, deu -> de, zh_en -> zh, en), and whether it speaks more than
// one, which a name can say without listing them (kokoro-multi-lang, Whisper).
func languagesOf(e Entry) (codes []string, multi bool) {
	add := func(c string) {
		if c = shortCode(c); c == "multi" {
			multi = true
		} else if c != "" && !slices.Contains(codes, c) {
			codes = append(codes, c)
		}
	}
	field := strings.ToLower(strings.ReplaceAll(e.Language, "-", "_"))
	first, second, _ := strings.Cut(field, "_")
	// a second part written in lower case is another language, not a region
	two := second != "" && strings.HasSuffix(e.Language, second) && nameCodes[second] != ""

	switch {
	case e.Origin == "huggingface":
		add(first)
		for _, t := range e.Tags {
			if t == "multilingual" {
				multi = true
			} else if len(t) == 2 && langCodes[t] || t == "yue" {
				add(t)
			}
		}
	default:
		name := strings.TrimPrefix(e.Name, "sherpa-onnx-")
		// a Piper, Mimic3 or MMS voice has one language, and its Language says it
		oneVoice := strings.HasPrefix(name, "vits-piper-") || strings.HasPrefix(name, "vits-mimic3-") || strings.HasPrefix(name, "vits-mms-")
		var listed []string
		if !oneVoice {
			listed = listedLanguages(name, first == "" || first == "multi")
		}
		// the name's order, when it lists the Language too
		if !slices.Contains(listed, shortCode(first)) {
			add(first)
		}
		for _, c := range listed {
			add(c)
		}
		if two {
			add(second)
		}
		if !oneVoice && multiNameRe.MatchString(name) {
			multi = true
		}
		if first == "" && multiWhisperRe.MatchString(e.Name) {
			multi = true
		}
	}
	return codes, multi || len(codes) > 1
}

// markLanguages sets Entry.Languages and Entry.Multilingual.
func markLanguages(e *Entry) { e.Languages, e.Multilingual = languagesOf(*e) }

// spoken is what markLanguages set, or would set on an entry it has not seen.
func spoken(e Entry) ([]string, bool) {
	if len(e.Languages) > 0 || e.Multilingual {
		return e.Languages, e.Multilingual
	}
	return languagesOf(e)
}

// matchLanguage is the language filter, as typed: "" matches all; en, eng or
// english match every model that speaks English; en_US (or en-us) matches only
// en_US; multilingual matches every model of several languages.
func matchLanguage(e Entry, want string) bool {
	norm := func(s string) string { return strings.ReplaceAll(strings.ToLower(strings.TrimSpace(s)), "-", "_") }
	want = norm(want)
	if want == "" {
		return true
	}
	if wantLang, wantRegion, ok := strings.Cut(want, "_"); ok {
		lang, region, _ := strings.Cut(norm(e.Language), "_")
		return shortCode(lang) == shortCode(wantLang) && region == wantRegion
	}
	codes, multi := spoken(e)
	for _, c := range askedLanguages(want) {
		if (c == "multi" && multi) || slices.Contains(codes, c) {
			return true
		}
	}
	return false
}

// matchLanguageWord is whether a language name typed into the text search
// ("german" -> de) is one of the entry's.
func matchLanguageWord(e Entry, code string) bool {
	codes, _ := spoken(e)
	return slices.Contains(codes, code)
}

// countLanguages counts the entries by each language they speak, and the ones
// of several languages under "multi".
func countLanguages(entries []Entry) map[string]int {
	n := map[string]int{}
	for _, e := range entries {
		codes, multi := spoken(e)
		for _, c := range codes {
			n[c]++
		}
		if multi {
			n["multi"]++
		}
	}
	return n
}
