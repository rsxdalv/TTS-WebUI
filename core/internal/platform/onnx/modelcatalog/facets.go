package modelcatalog

// Facets are the counts behind the choices of a page's filters.
type Facets struct {
	Tasks     map[string]int `json:"tasks"`
	Origins   map[string]int `json:"origins"`
	Families  map[string]int `json:"families"`
	Kinds     map[string]int `json:"kinds"`
	Languages map[string]int `json:"languages"`  // by language without region (language.go)
	Precision map[string]int `json:"precisions"` // precision.go
	Licenses  map[string]int `json:"licenses"`   // license.go
	Streaming map[string]int `json:"streaming"`  // "streaming" and "offline" (streaming.go)
}

// CountFacets counts the entries by what the filters ask about.
func CountFacets(entries []Entry) Facets {
	f := Facets{
		Tasks: map[string]int{}, Origins: map[string]int{}, Families: map[string]int{}, Kinds: map[string]int{},
		Languages: countLanguages(entries), Precision: countPrecisions(entries), Licenses: countLicenses(entries),
		Streaming: countStreaming(entries),
	}
	for _, e := range entries {
		f.Tasks[e.Task]++
		f.Origins[e.Origin]++
		f.Families[e.Family]++
		f.Kinds[e.Kind]++
	}
	return f
}

// filteredFacets are the counts for the filters as they are set (q). Stub: the
// whole list, whatever q asks.
func filteredFacets(entries []Entry, _ Query) Facets {
	return CountFacets(entries)
}
