package modelcatalog

import "strings"

// groupName sets StackKey, which entries that are builds of one model share
// (stack.go puts them in one item). It runs after describeName, and may adjust
// the Title and VariantLabel that describeName set.
//
// StackKey is the Title with the task, the language and (on Hugging Face) the
// author, so other voices, languages and authors never stack.
func groupName(e *Entry) {
	owner := ""
	if e.Origin == "huggingface" {
		if o, _, ok := strings.Cut(e.Name, "/"); ok {
			owner = o
		}
	}
	e.StackKey = strings.ToLower(strings.Join([]string{e.Origin, owner, e.Title, e.Task, e.Language}, "/"))
}
