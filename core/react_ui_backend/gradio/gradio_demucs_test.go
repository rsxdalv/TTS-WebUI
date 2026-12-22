package gradio

import (
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/react_ui_backend/jsjson"
)

func TestDemucsStemsNamesTheEnginesFilesByPosition(t *testing.T) {
	files := []any{obj("path", "a"), obj("path", "b"), obj("path", "c"), obj("path", "d")}
	got, err := demucsStemsOf(obj("data", files))
	if err != nil {
		t.Fatal(err)
	}
	list := got.([]any)
	if len(list) != 4 {
		t.Fatalf("got %d stems", len(list))
	}
	for i, want := range []string{"drums", "bass", "other", "vocals"} {
		item := list[i].(*jsjson.Object)
		if item.Get("typeName") != want || item.Get("audio") != files[i] {
			t.Fatalf("stem %d: %v", i, item)
		}
	}
	// fewer files than stems: only the stems it has
	got, _ = demucsStemsOf(obj("data", files[:2]))
	if n := len(got.([]any)); n != 2 {
		t.Fatalf("got %d stems", n)
	}
}
