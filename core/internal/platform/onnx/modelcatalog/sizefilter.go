package modelcatalog

import "math"

// matchSize is the size filter, in megabytes; 0 = no bound. An entry of unknown
// size (a Hugging Face repo) matches only when there is no bound: nothing says it
// is under a maximum, and there are thousands of them. Sizes are compared in
// whole megabytes, as the page writes them: a model shown as "50 MB" is not over 50.
func matchSize(e Entry, minMB, maxMB float64) bool {
	if e.Size == 0 {
		return minMB <= 0 && maxMB <= 0
	}
	mb := math.Round(e.SizeMB)
	return (maxMB <= 0 || mb <= maxMB) && mb >= minMB
}
