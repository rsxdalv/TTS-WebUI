package onnx

import (
	"context"
	"encoding/binary"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/dltest"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// TestRealInstallAndGenerate downloads the pinned runtime and the Kitten model
// (about 56 MB) into ONNX_REAL_ROOT, a scratch folder, and generates a clip with
// the real program. Opt-in: it needs the network.
func TestRealInstallAndGenerate(t *testing.T) {
	dir := os.Getenv("ONNX_REAL_ROOT")
	if dir == "" {
		t.Skip("set ONNX_REAL_ROOT to a scratch folder to download and run the real runtime")
	}
	root, err := paths.New(dir)
	if err != nil {
		t.Fatal(err)
	}
	p := New(Options{Root: root})
	ctx := context.Background()
	emit := func(l string) { t.Log(l) }
	if err := p.Install(ctx, emit); err != nil {
		t.Fatal(err)
	}
	e := platform.Entry{Package: "tts_webui_onnx.kitten_nano"}
	if !p.Create(ctx, e, emit) {
		t.Fatal("create failed")
	}
	wav, err := p.Generate(ctx, Request{Package: e.Package, Text: "Hello from the ONNX platform.", Voice: 1})
	if err != nil {
		t.Fatal(err)
	}
	if string(wav[:4]) != "RIFF" || len(wav) < 20000 {
		t.Fatalf("not a real clip: %d bytes", len(wav))
	}
	// Not silence: some 16-bit sample is far from zero.
	loud := false
	for i := 44; i+1 < len(wav); i += 2 {
		if v := int16(binary.LittleEndian.Uint16(wav[i:])); v > 2000 || v < -2000 {
			loud = true
			break
		}
	}
	if !loud {
		t.Fatal("the clip is silent")
	}
	// Cancel a long generation: the process stops and no file is left.
	long := ""
	for i := 0; i < 60; i++ {
		long += "This is a long sentence that takes a while to speak. "
	}
	cctx, cancel := context.WithCancel(ctx)
	done := make(chan error, 1)
	go func() { _, err := p.Generate(cctx, Request{Package: e.Package, Text: long}); done <- err }()
	time.Sleep(1500 * time.Millisecond)
	cancel()
	select {
	case err := <-done:
		if err == nil {
			t.Fatal("cancelled generation returned a clip")
		}
	case <-time.After(15 * time.Second):
		t.Fatal("generation did not stop")
	}
	if left, _ := os.ReadDir(filepath.Join(p.Dir(), "tmp")); len(left) != 0 {
		t.Fatalf("files left after cancel: %v", left)
	}
	if !p.Remove(ctx, e, emit) || p.EntryStatus(ctx, e).Installed {
		t.Fatal("remove failed")
	}
}

// TestRealEveryPinMatchesItsDownload downloads the pinned runtime and every pinned
// model (about 56 MB, streamed and hashed, nothing is stored) and compares what the
// server serves with the pin and its size. Skipped unless ONNX_REAL_PINS is set.
func TestRealEveryPinMatchesItsDownload(t *testing.T) {
	if os.Getenv("ONNX_REAL_PINS") == "" {
		t.Skip("ONNX_REAL_PINS is not set")
	}
	check := func(name string, a Archive) {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			got, n := dltest.RealSHA256(t, a.URL)
			t.Logf("%s: %d bytes, sha256 %s", a.URL, n, got)
			if got != a.SHA256 || (a.Size > 0 && n != a.Size) {
				t.Errorf("pin %s (%d bytes), download %s (%d bytes)", a.SHA256, a.Size, got, n)
			}
		})
	}
	for _, e := range engines {
		for key, a := range e.Archives {
			check("runtime/"+e.Version+"/"+key, a)
		}
	}
	for _, m := range Models() {
		check(m.Package, m.Archive)
	}
}

// TestRealInstallFromCatalog is the on-demand flow with nothing faked: the model is
// found in the live sherpa-onnx tts-models listing (the catalog's source), installed
// by InstallModel (the engine first, then the archive, checked against the digest
// GitHub lists), and a clip is generated with the real program. Opt-in: it needs the
// network, writes into ONNX_REAL_CATALOG (a scratch folder) and downloads the runtime
// and the model (a Piper voice is about 64 MB). ONNX_REAL_MODELS (comma separated
// archive names, without .tar.bz2) replaces the default voice; ONNX_REAL_OUT, when
// set, is a folder the clips are copied to for listening. ONNX_REAL_KEEP=1 keeps the
// models installed (to put them into a real install folder instead of a scratch one).
func TestRealInstallFromCatalog(t *testing.T) {
	dir := os.Getenv("ONNX_REAL_CATALOG")
	if dir == "" {
		t.Skip("set ONNX_REAL_CATALOG to a scratch folder to install a catalog model for real")
	}
	root, err := paths.New(dir)
	if err != nil {
		t.Fatal(err)
	}
	names := []string{"vits-piper-en_US-amy-low"}
	if v := os.Getenv("ONNX_REAL_MODELS"); v != "" {
		names = strings.Split(v, ",")
	}
	ctx := context.Background()
	snap, err := modelcatalog.New(modelcatalog.DefaultSource(), time.Hour, "").Get(ctx, false)
	if err != nil {
		t.Fatal(err)
	}
	p := New(Options{Root: root})
	emit := func(l string) { t.Log(l) }
	for _, name := range names {
		e, err := modelcatalog.FindEntry(snap.Entries, name)
		if err != nil {
			t.Fatal(err)
		}
		if n := NeedFor(e.Name); !n.Runnable {
			t.Fatalf("%s: %s", name, n.Reason)
		}
		m, ok := p.InstallModel(ctx, ModelSpec{Name: e.Name, URL: e.URL, SHA256: e.SHA256, Size: e.Size}, emit)
		if !ok {
			t.Fatalf("install of %s failed", name)
		}
		t.Logf("installed %s: kind %s, engine %s, layout %+v", m.Package, m.Kind, m.Engine, m.Layout)

		clip := func(speed float64) []byte {
			wav, err := p.Generate(ctx, Request{Package: m.Package, Text: "Hello from the ONNX platform. This voice was installed on demand.", Speed: speed})
			if err != nil {
				t.Fatal(err)
			}
			if len(wav) < 44 || string(wav[:4]) != "RIFF" {
				t.Fatalf("not a WAV: %d bytes", len(wav))
			}
			loud := false
			for i := 44; i+1 < len(wav); i += 2 {
				if v := int16(binary.LittleEndian.Uint16(wav[i:])); v > 2000 || v < -2000 {
					loud = true
					break
				}
			}
			if !loud {
				t.Fatal("the clip is silent")
			}
			return wav
		}
		normal, fast := clip(1), clip(2)
		t.Logf("%s: %d bytes at speed 1, %d bytes at speed 2", name, len(normal), len(fast))
		if len(fast) >= len(normal)*3/4 {
			t.Errorf("speed 2 must make a clearly shorter clip (the kind's length-scale option): %d vs %d bytes", len(fast), len(normal))
		}
		if out := os.Getenv("ONNX_REAL_OUT"); out != "" {
			_ = os.MkdirAll(out, 0o755)
			_ = os.WriteFile(filepath.Join(out, name+".wav"), normal, 0o644)
		}
		// a new Platform on the same folder still knows it, and Remove takes it away
		p2 := New(Options{Root: root})
		if !p2.EntryStatus(ctx, platform.Entry{Package: m.Package}).Installed {
			t.Error("the manifest was not read back")
		}
		if os.Getenv("ONNX_REAL_KEEP") != "" {
			continue
		}
		if !p2.Remove(ctx, platform.Entry{Package: m.Package}, emit) || len(p2.UserModels()) != 0 {
			t.Error("remove failed")
		}
	}
}
