package modelcatalog

import "testing"

func TestMatchLanguage(t *testing.T) {
	for _, c := range []struct {
		entry, want string
		match       bool
	}{
		{"en_US", "", true},
		{"", "", true},
		{"", "en", false},
		{"en_US", "en", true},
		{"en_US", " EN ", true},
		{"en_US", "english", true},
		{"en_US", "English", true},
		{"de_DE", "german", true},
		{"de_DE", "germ", true},
		{"de_DE", "ge", false},
		{"en_US", "german", false},
		{"en_US", "en_US", true},
		{"en_US", "en-us", true},
		{"en_GB", "en_US", false},
		{"en", "en_US", false},
		{"deu", "de", true},
		{"de", "deu", true},
		{"eng", "english", true},
		{"yue", "cantonese", true},
		{"multi", "multilingual", true},
		{"multi", "multi", true},
		{"ml", "malay", false},
		{"ml", "malayalam", true},
	} {
		if got := matchLanguage(Entry{Language: c.entry}, c.want); got != c.match {
			t.Errorf("matchLanguage(%q, %q) = %v, want %v", c.entry, c.want, got, c.match)
		}
	}
}
