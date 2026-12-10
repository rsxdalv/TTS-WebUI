package audiocpp

import (
	"context"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
)

// The opt-in real run of Magenta RealTime 3 through the app's own code (Server.Speak, the
// gen route, a real audiocpp_server). No release has the family, so the engine is a build of
// audio.cpp's main branch, which the test is told about:
//
//	AUDIOCPP_REAL_MAGENTA_SERVER  the audiocpp_server built from audio.cpp main (CPU is fine)
//	AUDIOCPP_REAL_MAGENTA_GGUF    magenta-rt3-base-q8_0.gguf (checked against the pin here)
//	AUDIOCPP_REAL_MAGENTA_TRACK   a WAV to accompany (optional: the masked run needs none)
//	AUDIOCPP_REAL_MAGENTA_OUT     a folder the clips are written to (optional)
//
// It makes a scratch install folder, links the two files into it as an installed platform
// and model, and asks for a masked clip and, with a track, an accompaniment with a style
// clip.
func TestRealMagentaThroughTheApp(t *testing.T) {
	server, gguf := os.Getenv("AUDIOCPP_REAL_MAGENTA_SERVER"), os.Getenv("AUDIOCPP_REAL_MAGENTA_GGUF")
	if server == "" || gguf == "" {
		t.Skip("AUDIOCPP_REAL_MAGENTA_SERVER and AUDIOCPP_REAL_MAGENTA_GGUF are not set")
	}
	root, err := paths.New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	p := New(Options{Root: root, Engine: EngineMain})
	m := magentaRT3
	if st, err := os.Stat(gguf); err != nil || st.Size() != m.Files[0].Size {
		t.Fatalf("%s is not the pinned file (size): %v", gguf, err)
	}
	if err := os.MkdirAll(p.BinDir(), 0o755); err != nil {
		t.Fatal(err)
	}
	// The server finds its libraries next to itself: link the whole build folder's files.
	entries, err := os.ReadDir(filepath.Dir(server))
	if err != nil {
		t.Fatal(err)
	}
	for _, e := range entries {
		if err := os.Symlink(filepath.Join(filepath.Dir(server), e.Name()), filepath.Join(p.BinDir(), e.Name())); err != nil {
			t.Fatal(err)
		}
	}
	state := `{"name":"audiocpp","version":"` + Version + `","row":"cpu","sha256":"x","installed_at":"2026-12-10T00:00:00Z"}`
	if err := os.WriteFile(p.stateFile(), []byte(state), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(p.ModelDir(m), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(gguf, filepath.Join(p.ModelDir(m), m.GGUF)); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(p.ModelDir(m), ModelFile), []byte(`{}`), 0o644); err != nil {
		t.Fatal(err)
	}
	// The pinned engine does not run it; the main build does.
	if New(Options{Root: root}).Runnable(m) || !p.Runnable(m) {
		t.Fatal("the engine gate is wrong for the pinned release or the main build")
	}
	srv := &Server{root: root, Engine: EngineMain, ReadyTimeout: 5 * time.Minute}
	t.Cleanup(srv.Stop)
	out := os.Getenv("AUDIOCPP_REAL_MAGENTA_OUT")
	save := func(name string, wav []byte) {
		if out == "" {
			return
		}
		if err := os.MkdirAll(out, 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(out, name), wav, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	ctx := context.Background()

	start := time.Now()
	clip, err := srv.Speak(ctx, SpeakRequest{Model: m.ID, Input: "warm acoustic groove, brushed drums",
		Options: map[string]any{"duration_sec": 4.0, "seed": 7.0}})
	if err != nil {
		t.Fatalf("masked run: %v", err)
	}
	t.Logf("masked: %.2f s of audio in %s (server start and model load included)", clip.Seconds, time.Since(start).Round(time.Second))
	save("masked.wav", clip.WAV)

	track := os.Getenv("AUDIOCPP_REAL_MAGENTA_TRACK")
	if track == "" {
		return
	}
	wav, err := os.ReadFile(track)
	if err != nil {
		t.Fatal(err)
	}
	start = time.Now()
	clip, err = srv.Speak(ctx, SpeakRequest{Model: m.ID, Input: "warm electric bass", Audio: wav,
		Options: map[string]any{"target_role": "bass", "seed": 7.0}})
	if err != nil {
		t.Fatalf("accompaniment: %v", err)
	}
	t.Logf("accompaniment: %.2f s of audio in %s (model already loaded)", clip.Seconds, time.Since(start).Round(time.Second))
	save("accompaniment.wav", clip.WAV)

	// The style as a clip: the masked run's own output stands in for an example.
	start = time.Now()
	clip2, err := srv.Speak(ctx, SpeakRequest{Model: m.ID, Audio: wav, Reference: clip.WAV[:min(len(clip.WAV), MaxReference)],
		Options: map[string]any{"target_role": "drums+other", "seed": 7.0}})
	if err != nil {
		t.Logf("accompaniment with a style clip: %v", err)
		t.Fail()
		return
	}
	t.Logf("accompaniment with a style clip and no text: %.2f s of audio in %s", clip2.Seconds, time.Since(start).Round(time.Second))
	save("accompaniment_style_clip.wav", clip2.WAV)
}
