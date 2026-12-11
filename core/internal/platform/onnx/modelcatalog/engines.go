package modelcatalog

// countEngines counts the matches by the engine they run on, for Result.Engines,
// so a page can say it once when it is the same for every row. Entries without an
// engine are not counted.
func countEngines(entries []Entry) map[string]int {
	counts := map[string]int{}
	for _, e := range entries {
		if e.Engine != "" {
			counts[e.Engine]++
		}
	}
	return counts
}
