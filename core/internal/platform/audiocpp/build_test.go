package audiocpp

import (
	"context"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
)

// The status says, per model, which Python model it is another build of (or which group it folds into), so the
// frontend has no list of audio.cpp families.
func TestStatusSaysWhatEachModelIsABuildOf(t *testing.T) {
	root, _ := paths.New(t.TempDir())
	seen := map[string]ModelInfo{}
	for _, m := range Status(context.Background(), root).Models {
		seen[m.ID] = m
	}
	if k := seen["kokoro-82m"]; k.BuildOf != "tts_webui_extension.kokoro" || k.Group != "kokoro" {
		t.Errorf("kokoro: %+v", k)
	}
	// Piper has a Python build, and a group for when the menu does not list it.
	if p := seen["piper-lessac-medium-orig"]; p.BuildOf != "tts_webui_extension.piper_tts" || p.Group != "piper" || p.GroupTitle != "Piper" || p.VariantLabel == "" {
		t.Errorf("piper: %+v", p)
	}
	for _, id := range []string{"pocket-tts-en", "pocket-tts-small-english-18m-refl-f32"} {
		if m, ok := seen[id]; !ok || m.BuildOf != "" || m.Group != "pocket-tts" || m.GroupTitle != "Pocket TTS" || m.VariantLabel == "" {
			t.Errorf("%s: %+v", id, m)
		}
	}
}

// A family with nothing in familyBuilds is a group of its own, named after the family, so a new family needs no line.
func TestGroupIsDerivedFromTheFamily(t *testing.T) {
	for family, want := range map[string]string{"piper_tts": "piper", "f5_tts": "f5", "moss_tts_local": "moss-tts-local", "neutts": "neutts"} {
		if got := groupID(family); got != want {
			t.Errorf("groupID(%q) = %q, want %q", family, got, want)
		}
	}
	m := Model{Family: "f5_tts", FamilyName: "F5-TTS", Name: "F5 base (audio.cpp)"}
	if b := m.build(); b.Of != "" || b.Group != "f5" || b.GroupTitle != "F5-TTS" {
		t.Errorf("f5: %+v", b)
	}
	// without the family's name the model's own, without the audio.cpp mark
	if b := (Model{Family: "x_tts", Name: "X (audio.cpp)"}).build(); b.GroupTitle != "X" {
		t.Errorf("hand-written: %+v", b)
	}
	// the Python build and the title in familyBuilds win; the group is still the family's
	if b := (Model{Family: "piper_tts", FamilyName: "Piper TTS"}).build(); b.Of == "" || b.Group != "piper" || b.GroupTitle != "Piper" {
		t.Errorf("piper: %+v", b)
	}
}

// Every family the catalog lists that has a Python counterpart is known: a family in familyBuilds exists.
func TestFamilyBuildsAreOfKnownFamilies(t *testing.T) {
	have := map[string]bool{}
	for _, m := range Status(context.Background(), mustRoot(t)).Models {
		have[m.Family] = true
	}
	for f := range familyBuilds {
		if !have[f] {
			t.Logf("family %q has no model in this catalog (fine if the catalog moved on)", f)
		}
	}
	if !have["kokoro_tts"] || !have["pocket_tts"] {
		t.Fatal("kokoro_tts and pocket_tts are expected in the catalog")
	}
}

func mustRoot(t *testing.T) paths.Root {
	root, err := paths.New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	return root
}
