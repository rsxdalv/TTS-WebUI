package openaiapi

import (
	"slices"
	"testing"
)

func TestWhichModelServesATranscription(t *testing.T) {
	installed := []string{"small", "big"}
	for _, c := range []struct {
		asked  string
		engine bool
		want   string
	}{
		{"big", true, "big"},
		{"big", false, "big"},
		{"whisper-1", false, "small"},
		{"", false, "small"},
		{"whisper-1", true, ""},
		{"other", false, ""},
	} {
		got, ok := localModel(c.asked, installed, c.engine)
		if got != c.want || ok != (c.want != "") {
			t.Errorf("localModel(%q, engine %v) = %q %v, want %q", c.asked, c.engine, got, ok, c.want)
		}
	}
	if _, ok := localModel("", nil, false); ok {
		t.Error("a model was picked from none")
	}
	if !slices.Equal(installed, []string{"small", "big"}) {
		t.Error("the list was changed")
	}
}
