//go:build linux

package vramsrc

import "testing"

func TestParentOfStat(t *testing.T) {
	for stat, want := range map[string]int{
		"123 (python) S 45 123 123 0 -1":         45,
		"123 (a b) c (d) S 77 1 1 0 -1":          77, // comm with spaces and parentheses
		"1 (systemd) S 0 1 1 0 -1 4194560 12345": 0,
	} {
		if got, ok := parentOfStat(stat); !ok || got != want {
			t.Errorf("%q: got %d %v, want %d", stat, got, ok, want)
		}
	}
	if _, ok := parentOfStat("garbage"); ok {
		t.Error("garbage has no parent")
	}
}
