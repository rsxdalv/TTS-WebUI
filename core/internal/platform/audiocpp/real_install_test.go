package audiocpp

import (
	"context"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform"
)

// The opt-in real run of models: AUDIOCPP_REAL_INSTALL is an install folder that already
// has the audiocpp platform (platforms/audiocpp/bin), and AUDIOCPP_REAL_MODELS the package
// names to install and speak with, comma separated. A model that clones a voice needs
// a reference clip: AUDIOCPP_REAL_REFERENCE is a WAV file, or AUDIOCPP_REAL_REFERENCE_MODEL
// an installed model's id (for example kokoro-82m) that speaks one first. It downloads the model files from
// Hugging Face (checked against their sha256), starts the audio.cpp server on them,
// generates a clip and says what came back. AUDIOCPP_REAL_KEEP=1 keeps the model folders.
//
//	AUDIOCPP_REAL_INSTALL=C:\...\tts-webui AUDIOCPP_REAL_MODELS=audiocpp_lfm2_audio_1_5b_q4_0 go test ./internal/platform/audiocpp -run TestRealModelsSpeak -v -timeout 40m
func TestRealModelsSpeak(t *testing.T) {
	dir, names := os.Getenv("AUDIOCPP_REAL_INSTALL"), os.Getenv("AUDIOCPP_REAL_MODELS")
	if dir == "" || names == "" {
		t.Skip("AUDIOCPP_REAL_INSTALL and AUDIOCPP_REAL_MODELS are not set")
	}
	root, err := paths.New(dir)
	if err != nil {
		t.Fatal(err)
	}
	p := New(Options{Root: root})
	if !p.Status(context.Background()).Ready {
		t.Fatalf("%s has no audiocpp platform installed", dir)
	}
	for _, pkg := range strings.Split(names, ",") {
		pkg := strings.TrimSpace(pkg)
		t.Run(pkg, func(t *testing.T) {
			m, ok := p.modelFor(pkg)
			if !ok {
				t.Fatalf("%s is not a model of this version", pkg)
			}
			e := platform.Entry{Package: pkg}
			ctx, cancel := context.WithTimeout(context.Background(), 30*time.Minute)
			defer cancel()
			if os.Getenv("AUDIOCPP_REAL_KEEP") == "" {
				t.Cleanup(func() { ServerFor(root).Stop(); p.Remove(context.Background(), e, func(string) {}) })
			}
			if !p.Create(ctx, e, func(l string) { t.Log(l) }) {
				t.Fatal("install failed")
			}
			if !p.EntryStatus(ctx, e).Installed {
				t.Fatalf("not installed after Create: %d files %v", len(m.Files), m.ModelFiles())
			}
			start := time.Now()
			req := SpeakRequest{Model: m.ID, Input: "Hello there. This is a short test of the speech model."}
			if f := os.Getenv("AUDIOCPP_REAL_REFERENCE"); f != "" {
				b, err := os.ReadFile(f)
				if err != nil {
					t.Fatal(err)
				}
				req.Reference = b
			} else if id := os.Getenv("AUDIOCPP_REAL_REFERENCE_MODEL"); id != "" && m.Clone {
				ref, err := ServerFor(root).Speak(ctx, SpeakRequest{Model: id, Input: "The quick brown fox jumps over the lazy dog, and then it takes a long rest in the sun."})
				if err != nil {
					t.Fatalf("making the reference with %s: %v", id, err)
				}
				t.Logf("reference clip from %s: %.2f s", id, ref.Seconds)
				req.Reference, req.ReferenceText = ref.WAV, "The quick brown fox jumps over the lazy dog, and then it takes a long rest in the sun."
			}
			clip, err := ServerFor(root).Speak(ctx, req)
			if err != nil {
				t.Fatalf("Speak: %v\nserver log:\n%s", err, strings.Join(ServerFor(root).Lines(), "\n"))
			}
			t.Logf("%s: %d files (%v), a %.2f s clip, %d bytes, in %s", m.ID, len(m.Files), m.ModelFiles(), clip.Seconds, len(clip.WAV), time.Since(start).Round(time.Millisecond))
			if clip.Seconds < 0.3 || len(clip.WAV) < 4000 {
				t.Errorf("the clip is too short to be speech: %.2f s", clip.Seconds)
			}
		})
	}
}
