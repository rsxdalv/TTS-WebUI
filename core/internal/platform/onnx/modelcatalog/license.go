package modelcatalog

import "strings"

// matchLicense is the license filter: a part of the license id, e.g. apache.
// "" matches all.
func matchLicense(e Entry, want string) bool {
	return want == "" || strings.Contains(lower(e.License), lower(want))
}

// countLicenses counts the entries by license id, for the choices of the filter.
// An entry that lists no license is not counted.
func countLicenses(entries []Entry) map[string]int {
	n := map[string]int{}
	for _, e := range entries {
		if e.License != "" {
			n[strings.ToLower(e.License)]++
		}
	}
	return n
}
