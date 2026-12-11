package modelcatalog

import (
	"regexp"
	"strings"
)

// groupName sets StackKey, which entries that are builds of one model share
// (stack.go puts them in one item). It runs after describeName, and may adjust
// the Title and VariantLabel that describeName set.
//
// StackKey is the Title with the task, the language and (on Hugging Face) the
// author, so other voices, languages and authors never stack.
//
// Whisper is the exception: its English-only ".en" builds and its multilingual
// ones are one family of sizes, so they stack, and the VariantLabel says which
// is which ("tiny, English only", "tiny, multilingual").
func groupName(e *Entry) {
	language := e.Language
	if strings.Contains(strings.ToLower(e.Name), "whisper") {
		switch {
		case englishOnlyRe.MatchString(e.Name):
			e.Title = withoutWord(e.Title, "en")
			e.VariantLabel = addMark(e.VariantLabel, "English only")
		case e.Origin != "huggingface" && e.Title == "Whisper":
			e.VariantLabel = addMark(e.VariantLabel, "multilingual")
		}
		// A repo's language tags do not say which build it is.
		if e.Origin == "huggingface" || language == "en" || language == "multi" {
			language = ""
		}
	}
	e.StackKey = strings.ToLower(strings.Join([]string{e.Origin, repoOwner(*e), e.Title, e.Task, language}, "/"))
}

// englishOnlyRe finds Whisper's mark for an English-only build: tiny.en.
var englishOnlyRe = regexp.MustCompile(`(?i)\.en($|[-_.])`)

// repoOwner is the author of a Hugging Face entry, "" for any other.
func repoOwner(e Entry) string {
	if e.Origin != "huggingface" {
		return ""
	}
	owner, _, ok := strings.Cut(e.Name, "/")
	if !ok {
		return ""
	}
	return owner
}

// withoutWord drops a word from a title, unless nothing would be left.
func withoutWord(title, word string) string {
	var kept []string
	for _, w := range strings.Fields(title) {
		if !strings.EqualFold(w, word) {
			kept = append(kept, w)
		}
	}
	if len(kept) == 0 {
		return title
	}
	return strings.Join(kept, " ")
}

func addMark(label, mark string) string {
	if label == "" {
		return mark
	}
	return label + ", " + mark
}
