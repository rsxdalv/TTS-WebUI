package modelcatalog

import "testing"

func TestMatchSize(t *testing.T) {
	known := Entry{Size: 100 << 20, SizeMB: 100}
	unknown := Entry{}
	for _, c := range []struct {
		e        Entry
		min, max float64
		want     bool
	}{
		{known, 0, 0, true},
		{known, 50, 200, true},
		{known, 100, 100, true},
		{known, 0, 50, false},
		{known, 200, 0, false},
		{Entry{Size: 1, SizeMB: 50.4}, 0, 50, true},
		{Entry{Size: 1, SizeMB: 50.6}, 0, 50, false},
		{Entry{Size: 1, SizeMB: 499.6}, 500, 0, true},
		{unknown, 0, 0, true},
		{unknown, 0, 50, false},
		{unknown, 50, 0, false},
	} {
		if got := matchSize(c.e, c.min, c.max); got != c.want {
			t.Errorf("matchSize(size %v, %v, %v) = %v, want %v", c.e.SizeMB, c.min, c.max, got, c.want)
		}
	}
}
