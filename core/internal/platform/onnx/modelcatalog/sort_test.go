package modelcatalog

import (
	"strings"
	"testing"
	"time"
)

func TestSortEntriesBothWays(t *testing.T) {
	day := func(d int) time.Time { return time.Date(2024, 1, d, 0, 0, 0, 0, time.UTC) }
	all := []Entry{
		{Name: "b", Size: 2, Downloads: 30, Updated: day(1)},
		{Name: "c"},
		{Name: "a", Size: 1, Downloads: 10, Updated: day(2)},
	}
	for key, want := range map[string]string{
		"name": "abc", "-name": "cba",
		// unknown size and date stay last whichever way
		"size": "abc", "-size": "bac",
		"downloads": "bac", "-downloads": "cab",
		"updated": "abc", "-updated": "bac",
		"bogus": "abc",
	} {
		hit := append([]Entry(nil), all...)
		sortEntries(hit, key)
		var got strings.Builder
		for _, e := range hit {
			got.WriteString(e.Name)
		}
		if got.String() != want {
			t.Errorf("sort=%s: got %s, want %s", key, got.String(), want)
		}
	}
}
