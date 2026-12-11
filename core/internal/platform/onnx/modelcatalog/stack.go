package modelcatalog

// stackEntries makes one item of the entries that share a StackKey (names.go).
// hits is filtered and sorted; the answer keeps that order, and an item that
// stands for two or more builds carries all of them in Variants. Paging comes
// after, so a page counts stacks.
//
// For now nothing is stacked.
func stackEntries(hits []Entry) []Entry {
	return hits
}
