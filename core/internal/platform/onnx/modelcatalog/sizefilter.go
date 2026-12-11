package modelcatalog

// matchSize is the size filter, in megabytes; 0 = no bound. An entry of unknown
// size (a Hugging Face repo) passes a maximum and fails a minimum.
func matchSize(e Entry, minMB, maxMB float64) bool {
	if e.Size == 0 {
		return minMB <= 0
	}
	return (maxMB <= 0 || e.SizeMB <= maxMB) && e.SizeMB >= minMB
}
