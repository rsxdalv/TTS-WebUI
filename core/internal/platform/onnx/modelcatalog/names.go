package modelcatalog

import "strings"

// describeName splits an entry's name into what the page shows: Title (the name
// for people), StackKey (shared by the builds of one model, which stack.go puts
// in one item) and VariantLabel (what tells this build from the others of its
// stack). It runs after the app's Annotate, so every field of e is set.
//
// For now the title is the name without its archive extension and every entry is
// a stack of its own.
func describeName(e *Entry) {
	e.Title = strings.TrimSuffix(strings.TrimSuffix(e.Name, ".tar.bz2"), ".onnx")
	e.StackKey = e.Origin + "/" + e.Name
	e.VariantLabel = ""
}
