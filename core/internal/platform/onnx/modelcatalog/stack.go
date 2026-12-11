package modelcatalog

// stackEntries makes one item of the entries that share a StackKey (names.go).
// hits is filtered and sorted; the answer keeps that order, and an item that
// stands for two or more builds carries all of them in Variants. Paging comes
// after, so a page counts stacks.
//
// A stack takes the place, and the fields, of its first build in the sort order:
// the most downloaded one, the smallest one, and so on. An entry without a key
// is never stacked.
func stackEntries(hits []Entry) []Entry {
	out := make([]Entry, 0, len(hits))
	at := map[string]int{} // StackKey -> index in out
	builds := map[int][]Entry{}
	for _, e := range hits {
		if e.StackKey == "" {
			out = append(out, e)
			continue
		}
		i, seen := at[e.StackKey]
		if !seen {
			i = len(out)
			at[e.StackKey] = i
			out = append(out, e)
		}
		builds[i] = append(builds[i], e)
	}
	for i, list := range builds {
		if len(list) > 1 {
			out[i].Variants = list
		}
	}
	return out
}
