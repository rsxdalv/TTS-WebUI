package modelcatalog

// matchSize is the size filter, in megabytes; 0 = no bound. An entry of unknown
// size (a Hugging Face repo) matches only when there is no bound: nothing says it
// is under a maximum, and there are thousands of them.
func matchSize(e Entry, minMB, maxMB float64) bool {
	if e.Size == 0 {
		return minMB <= 0 && maxMB <= 0
	}
	return (maxMB <= 0 || e.SizeMB <= maxMB) && e.SizeMB >= minMB
}
