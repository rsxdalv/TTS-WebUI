package main

import "testing"

func TestPackageTask(t *testing.T) {
	for _, c := range []struct {
		id    string
		tasks []string
		want  string
	}{
		{"stable_audio_3_small_sfx_q8_0", []string{"music", "sfx", "edit"}, "sfx"},
		{"stable_audio_3_small_music_f16", []string{"music", "sfx", "edit"}, "music"},
		{"stable_audio_3_medium_q8_0", []string{"music", "sfx", "edit"}, "music"},
		{"moss_soundeffect_q8_0", []string{"sfx"}, "sfx"},
		{"some_tts_q8_0", []string{"tts", "clone"}, ""},
		{"x_music_q8_0", []string{"sfx"}, "sfx"},
	} {
		if got := packageTask(c.id, c.tasks); got != c.want {
			t.Errorf("packageTask(%q, %v) = %q, want %q", c.id, c.tasks, got, c.want)
		}
	}
}

func TestSetOf(t *testing.T) {
	got := setOf(" a, b ,,c")
	if len(got) != 3 || !got["a"] || !got["b"] || !got["c"] {
		t.Errorf("setOf = %v", got)
	}
	if len(setOf("")) != 0 {
		t.Error("an empty list is not empty")
	}
}
