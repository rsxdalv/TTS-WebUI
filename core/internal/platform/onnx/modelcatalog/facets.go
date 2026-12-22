package modelcatalog

import "strings"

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

// filteredFacets are the counts for the filters as they are set (q): each
// choice says how many results picking it would give. So a dimension is counted
// with every filter but its own, and in what a result is: stacks with q.Stack,
// models otherwise (Result.Total). The value a filter is set to stays listed,
// with 0, when nothing else it is combined with has it.
func filteredFacets(entries []Entry, q Query) Facets {
	count := func(without func(*Query), values func(Entry) map[string]int) map[string]int {
		rest := q
		without(&rest)
		n := map[string]int{}
		stacks := map[[2]string]bool{} // (value, StackKey) already counted
		for _, e := range entries {
			if !rest.match(e) {
				continue
			}
			for v := range values(e) {
				if q.Stack && e.StackKey != "" {
					if stacks[[2]string{v, e.StackKey}] {
						continue
					}
					stacks[[2]string{v, e.StackKey}] = true
				}
				n[v]++
			}
		}
		return n
	}
	one := func(v string) map[string]int { return map[string]int{v: 1} }
	each := func(counter func([]Entry) map[string]int) func(Entry) map[string]int {
		return func(e Entry) map[string]int { return counter([]Entry{e}) }
	}

	f := Facets{
		Tasks:     count(func(q *Query) { q.Task = "" }, func(e Entry) map[string]int { return one(e.Task) }),
		Origins:   count(func(q *Query) { q.Origin = "" }, func(e Entry) map[string]int { return one(e.Origin) }),
		Families:  count(func(q *Query) { q.Family = "" }, func(e Entry) map[string]int { return one(e.Family) }),
		Kinds:     count(func(q *Query) { q.Kind = "" }, func(e Entry) map[string]int { return one(e.Kind) }),
		Languages: count(func(q *Query) { q.Language = "" }, each(countLanguages)),
		Precision: count(func(q *Query) { q.Precision = "" }, each(countPrecisions)),
		Licenses:  count(func(q *Query) { q.License = "" }, each(countLicenses)),
		Streaming: count(func(q *Query) { q.Streaming = "" }, each(countStreaming)),
	}
	keepChosen(f.Tasks, q.Task)
	keepChosen(f.Origins, q.Origin)
	keepChosen(f.Families, q.Family)
	keepChosen(f.Kinds, q.Kind)
	keepChosen(f.Precision, strings.ToLower(q.Precision))
	keepChosen(f.Streaming, q.Streaming)
	return f
}

// keepChosen lists the chosen value of a select even when it counts nothing, so
// the select can still show what it is set to.
func keepChosen(counts map[string]int, chosen string) {
	if chosen == "" {
		return
	}
	for v := range counts {
		if strings.EqualFold(v, chosen) {
			return
		}
	}
	counts[chosen] = 0
}
