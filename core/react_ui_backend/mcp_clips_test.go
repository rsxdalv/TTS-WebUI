package react_ui_backend

import (
	"context"
	"os"
	"path/filepath"
	"slices"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/assistant"
)

func TestClipsAreNamedNeverPathed(t *testing.T) {
	root := t.TempDir()
	c := appClips{store: &assistant.AudioStore{Dir: filepath.Join(root, "audio")}, outputs: filepath.Join(root, "outputs")}
	made, err := c.store.Save([]byte("mine"))
	if err != nil {
		t.Fatal(err)
	}
	name := "2026-01-02_03-04-05__x"
	if err := os.MkdirAll(filepath.Join(c.outputs, name), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(c.outputs, name, name+".wav"), []byte("old"), 0o644); err != nil {
		t.Fatal(err)
	}
	if got := c.Recent(context.Background()); !slices.Equal(got, []string{made, name}) {
		t.Errorf("recent = %v", got)
	}
	for ref, want := range map[string]string{made: "mine", name: "old"} {
		if b, err := c.Open(context.Background(), ref); err != nil || string(b) != want {
			t.Errorf("%s: %q %v", ref, b, err)
		}
	}
	for _, bad := range []string{"", "..", "../outputs/" + name, name + "/" + name + ".wav", `C:\x`, "nothing"} {
		if _, err := c.Open(context.Background(), bad); err == nil {
			t.Errorf("%q was opened", bad)
		}
	}
}
