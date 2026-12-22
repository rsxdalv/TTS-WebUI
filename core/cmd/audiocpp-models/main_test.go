package main

import (
	"strings"
	"testing"
)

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
		{"seed_vc_mlx_q8_0", []string{"vc", "svc"}, "vc"},
		{"soulx_singer_svc_q8_0", []string{"music", "svc"}, "vc"},
		{"soulx_singer_svs_q8_0", []string{"music", "svc"}, "music"},
		{"htdemucs_q8_0", []string{"sep"}, "sep"},
		{"mossformer2_ss_16k_f32", []string{"sep", "s2s"}, "sep"},
		{"miocodec_q8_0", []string{"vc", "s2s"}, "vc"},
		{"vevo_unrelated", []string{"edit", "s2s"}, ""},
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

// The page offers only what a browser can fill: no option that names a file on the server, and
// the transcript of the reference clip has its own field. A required option stays required.
func TestPageOptions(t *testing.T) {
	in := []specOption{
		{Name: "instruct", Type: "string", Required: true},
		{Name: "reference_text", Type: "string"},
		{Name: "noise_file", Type: "path"},
		{Name: "source_audio", Type: "audio_path"},
		{Name: "speaker_embedding_file", Type: "string"},
		{Name: "voice_samples", Type: "string"},
		{Name: "speakers", Type: "path_list"},
		{Name: "seed", Type: "int", Min: float64(0)},
		{Name: "route", Type: "enum", Values: []string{"a", "b"}},
		{Name: "do_sample", Type: "bool"},
	}
	var got []string
	for _, o := range pageOptions("vibevoice", in) {
		got = append(got, o.Name)
	}
	if want := "instruct seed route do_sample"; strings.Join(got, " ") != want {
		t.Errorf("pageOptions = %v, want %s", got, want)
	}
	if o := pageOptions("x", in)[0]; !o.Required {
		t.Error("a required option lost its flag")
	}
	if n := len(pageOptions("ace_step", []specOption{{Name: "reference_audio", Type: "string"}, {Name: "lyrics", Type: "string"}})); n != 1 {
		t.Errorf("ace_step reference_audio (a server path) was kept: %d options", n)
	}
}
