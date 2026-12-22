package modelcatalog

import (
	"maps"
	"testing"
)

func TestMatchLicense(t *testing.T) {
	for _, c := range []struct {
		license, want string
		match         bool
	}{
		{"apache-2.0", "", true},
		{"", "", true},
		{"", "apache", false},
		{"apache-2.0", "apache", true},
		{"apache-2.0", "Apache 2.0", true},
		{"apache-2.0", "  ", true},
		{"cc-by-nc-4.0", "cc-by", true},
		{"cc-by-nc-4.0", "CC BY NC", true},
		{"cc-by-nc-4.0", "cc-by-4.0", false},
		{"gpl-3.0", "gpl-3.0", true},
		{"agpl-3.0", "gpl-3.0", false},
		{"lgpl-3.0", "gpl-3.0", false},
		{"agpl-3.0", "gpl", true},
		{"agpl-3.0", "agpl-3.0", true},
		{"apache-2.0", "2.0", true},
		{"bigscience-openrail-m", "openrail", true},
		{"mit", "apache", false},
	} {
		if got := matchLicense(Entry{License: c.license}, c.want); got != c.match {
			t.Errorf("matchLicense(%q, %q) = %v, want %v", c.license, c.want, got, c.match)
		}
	}
}

func TestCountLicenses(t *testing.T) {
	got := countLicenses([]Entry{{License: "apache-2.0"}, {License: "Apache-2.0"}, {License: "mit"}, {}})
	if want := map[string]int{"apache-2.0": 2, "mit": 1}; !maps.Equal(got, want) {
		t.Errorf("countLicenses = %v, want %v", got, want)
	}
}

func TestMatchLicenseKnown(t *testing.T) {
	for _, c := range []struct {
		license     string
		only, match bool
	}{
		{"", false, true},
		{"", true, false},
		{"unknown", true, false},
		{"unknown", false, true},
		{"other", true, true},
		{"apache-2.0", true, true},
	} {
		if got := matchLicenseKnown(Entry{License: c.license}, c.only); got != c.match {
			t.Errorf("matchLicenseKnown(%q, %v) = %v, want %v", c.license, c.only, got, c.match)
		}
	}
}
