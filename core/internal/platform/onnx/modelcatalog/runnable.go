package modelcatalog

// matchRunnable is the "runnable" filter (runnable=true): whether this app can
// run the entry, from what Annotate said about it.
//
// For now everything passes.
func matchRunnable(_ Entry) bool {
	return true
}
