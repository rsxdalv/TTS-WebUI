package modelcatalog

import (
	"strings"
	"unicode"
)

// matchLicense is the license filter: a part of the license id, e.g. apache or
// cc-by. Spaces count as the id's hyphens, so "Apache 2.0" works. A part with a
// version number starts at a word of the id: gpl-3.0 is not agpl-3.0 or
// lgpl-3.0, while gpl alone finds all three. "" matches all.
func matchLicense(e Entry, want string) bool {
	want = strings.Join(strings.Fields(lower(want)), "-")
	if want == "" {
		return true
	}
	id := lower(e.License)
	if !strings.ContainsFunc(want, unicode.IsDigit) {
		return strings.Contains(id, want)
	}
	for at := 0; ; at++ {
		i := strings.Index(id[at:], want)
		if i < 0 {
			return false
		}
		at += i
		if at == 0 || !unicode.IsLetter(rune(id[at-1])) {
			return true
		}
	}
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

// matchLicenseKnown is the "known license only" filter (license_known=true): it
// leaves out an entry that lists no license, or whose card says "unknown".
func matchLicenseKnown(e Entry, only bool) bool {
	return !only || (e.License != "" && !strings.EqualFold(e.License, "unknown"))
}
