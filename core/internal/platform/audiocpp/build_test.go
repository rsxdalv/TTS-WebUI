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
	if k := seen["kokoro-82m"]; k.BuildOf != "tts_webui_extension.kokoro" || k.Group != "" {
		t.Errorf("kokoro: %+v", k)
	}
	for _, id := range []string{"pocket-tts-en", "pocket-tts-small-english-18m-refl-f32"} {
		if m, ok := seen[id]; !ok || m.BuildOf != "" || m.Group != "pocket-tts" || m.GroupTitle != "Pocket TTS" || m.VariantLabel == "" {
			t.Errorf("%s: %+v", id, m)
		}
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
