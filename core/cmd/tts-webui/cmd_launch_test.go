package main

import "testing"

func TestAutoStartApp(t *testing.T) {
	for _, c := range []struct {
		name                                string
		start, noAutostart, dev, downloaded bool
		want                                bool
	}{
		{"downloaded install starts the app", false, false, false, true, true},
		{"not downloaded opens the launcher page", false, false, false, false, false},
		{"--start starts it anywhere", true, false, false, false, true},
		{"--start wins over --no-autostart", true, true, false, true, true},
		{"--no-autostart keeps the page", false, true, false, true, false},
		{"--dev keeps the frontend alone", false, false, true, true, false},
	} {
		if got := autoStartApp(c.start, c.noAutostart, c.dev, c.downloaded); got != c.want {
			t.Errorf("%s: got %v, want %v", c.name, got, c.want)
		}
	}
}
