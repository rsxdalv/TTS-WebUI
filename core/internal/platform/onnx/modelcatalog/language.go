package modelcatalog

import (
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

// matchLanguage is the language filter, as typed: "" matches all; en, eng or
// english match en_US and en_GB; en_US (or en-us) matches only en_US.
func matchLanguage(e Entry, want string) bool {
	norm := func(s string) string { return strings.ReplaceAll(strings.ToLower(strings.TrimSpace(s)), "-", "_") }
	want = norm(want)
	if want == "" {
		return true
	}
	lang, region, _ := strings.Cut(norm(e.Language), "_")
	if lang == "" {
		return false
	}
	if wantLang, wantRegion, ok := strings.Cut(want, "_"); ok {
		return shortCode(lang) == shortCode(wantLang) && region == wantRegion
	}
	return slices.Contains(askedLanguages(want), shortCode(lang))
}

// markLanguages sets Entry.Languages and Entry.Multilingual. Stub.
func markLanguages(_ *Entry) {}

// matchLanguageWord is whether a language name typed into the text search
// ("german" -> de) is one of the entry's.
func matchLanguageWord(e Entry, code string) bool { return e.LangBase() == code }

// countLanguages counts the entries by language without region.
func countLanguages(entries []Entry) map[string]int {
	n := map[string]int{}
	for _, e := range entries {
		if l := e.LangBase(); l != "" {
			n[l]++
		}
	}
	return n
}
