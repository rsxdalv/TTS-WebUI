package modelcatalog

// matchRunnable is the "runnable" filter (runnable=true): whether this app has an
// engine for the entry, from what Annotate said about it. An entry without one is
// what the page shows as running on "not yet".
func matchRunnable(e Entry) bool {
	return e.Engine != ""
}
