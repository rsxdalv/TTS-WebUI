package modelcatalog

import "strings"

// markPrecision tidies Entry.Precision once an entry is listed. Stub: what the
// source's name parsing read stays.
func markPrecision(_ *Entry) {}

// matchPrecision is the quantization filter (precision=): "" matches all,
// "default" the entries whose name says none.
func matchPrecision(e Entry, want string) bool {
	if want == "" {
		return true
	}
	p := strings.ToLower(want)
	if p == "default" {
		p = ""
	}
	return e.Precision == p
}

func countPrecisions(entries []Entry) map[string]int {
	n := map[string]int{}
	for _, e := range entries {
		p := e.Precision
		if p == "" {
			p = "default"
		}
		n[p]++
	}
	return n
}
