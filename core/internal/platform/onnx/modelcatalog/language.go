package modelcatalog

import "strings"

// matchLanguage is the language filter: "" matches all, en matches en_US and
// en_GB, en_US matches only en_US.
func matchLanguage(e Entry, want string) bool {
	if want == "" {
		return true
	}
	l := strings.ToLower(want)
	if strings.Contains(l, "_") {
		return strings.ToLower(e.Language) == l
	}
	return e.LangBase() == l
}
