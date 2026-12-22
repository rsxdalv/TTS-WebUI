package onnx

import (
	"encoding/json"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
)

func TestVoxlockMatchesTheTwoAssets(t *testing.T) {
	var got []string
	for _, e := range snapshotEntries(t) {
		if k, ok := kindFor(e); ok && k.Name == "voxlock" {
			got = append(got, e.Name)
			n := NeedForEntry(e)
			if !n.Runnable || n.Engine != "v2.0.3" {
				t.Errorf("%s: %+v, want runnable on v2.0.3", e.Name, n)
			}
		}
	}
	if strings.Join(got, ",") != "sherpa-onnx-voxlock-int8.tar.bz2,sherpa-onnx-voxlock.tar.bz2" {
		t.Errorf("voxlock takes %v", got)
	}
}

func voxlockTouch(t *testing.T, dir string, names ...string) {
	t.Helper()
	for _, n := range names {
		p := filepath.Join(dir, filepath.FromSlash(n))
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, nil, 0o644); err != nil {
			t.Fatal(err)
		}
	}
}

// The file lists of the two archives (tar -tj of the real ones).
func TestVoxlockDiscoverAndArgs(t *testing.T) {
	k := registry["voxlock"]
	for name, tc := range map[string]struct {
		files []string
		chunk string
	}{
		"int8": {[]string{"enroll.onnx", "chunk_int8.onnx", "README.md", "test_wavs/en-combined.wav"}, "chunk_int8.onnx"},
		"fp32": {[]string{"enroll.onnx", "chunk.onnx", "README.md", "test_wavs/en-combined.wav"}, "chunk.onnx"},
	} {
		dir := t.TempDir()
		voxlockTouch(t, dir, tc.files...)
		l, err := k.Discover(dir)
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		if l[roleVoxlockEnroll] != "enroll.onnx" || l[roleVoxlockChunk] != tc.chunk {
			t.Errorf("%s: layout %v", name, l)
		}
		args := strings.Join(k.Args(dir, l), " ")
		for _, want := range []string{"--speech-denoiser-voxlock-enroll-model=" + filepath.Join(dir, "enroll.onnx"), "--speech-denoiser-voxlock-chunk-model=" + filepath.Join(dir, tc.chunk)} {
			if !strings.Contains(args, want) {
				t.Errorf("%s: %q lacks %q", name, args, want)
			}
		}
	}
	if _, err := k.Discover(t.TempDir()); err == nil {
		t.Error("an empty folder is not a voxlock model")
	}
}

func TestVoxlockRunArgs(t *testing.T) {
	a := strings.Join(registry["voxlock"].RunArgs(nil, RunInput{Wav: "/in.wav", OutDir: "/out"}), " ")
	if !strings.Contains(a, "--input-wav=/in.wav") || !strings.Contains(a, "--output-wav="+filepath.Join("/out", "isolated.wav")) {
		t.Errorf("run args %q", a)
	}
}

// voxlockLinuxEngine is the Linux build of v2.0.3, for validation only: the app pins
// the Windows one. validate_test.go gives a platform no other engine than the default,
// so the voxlock models are validated here:
//
//	ONNX_VOXLOCK_VALIDATE_ROOT=/tmp/x ONNX_VOXLOCK_VALIDATE_ASSETS=sherpa-onnx-voxlock-int8.tar.bz2 \
//	  go test ./internal/platform/onnx -run TestVoxlockValidate -v
//
// ONNX_VALIDATE_WAV is the clip, as for TestValidateModels.
func TestVoxlockValidate(t *testing.T) {
	dir, assets := os.Getenv("ONNX_VOXLOCK_VALIDATE_ROOT"), os.Getenv("ONNX_VOXLOCK_VALIDATE_ASSETS")
	if dir == "" || assets == "" {
		t.Skip("set ONNX_VOXLOCK_VALIDATE_ROOT and ONNX_VOXLOCK_VALIDATE_ASSETS")
	}
	voxlockValidate(t, dir, strings.Split(assets, ","), "v2.0.3", Archive{
		URL:    "https://github.com/k2-fsa/sherpa-onnx/releases/download/v2.0.3/sherpa-onnx-v2.0.3-linux-x64-shared.tar.bz2",
		SHA256: "615b1bf0140bf09051c15fde6579e48543696352ebd477217d2e69b49d9aec13",
	})
}

func voxlockValidate(t *testing.T, dir string, assets []string, version string, a Archive) {
	root, err := paths.New(dir)
	if err != nil {
		t.Fatal(err)
	}
	p := New(Options{Root: root, Threads: runtime.NumCPU(), Engines: map[string]Archive{version: a}})
	p.env = []string{"LD_LIBRARY_PATH=" + filepath.Join(p.EngineDir(version), "lib")}
	for _, asset := range assets {
		asset = strings.TrimSpace(asset)
		t.Run(asset, func(t *testing.T) {
			v := validate(t, p, asset)
			b, _ := json.MarshalIndent(v, "", "  ")
			t.Logf("%s", b)
			if !v.OK {
				t.Fail()
			}
		})
	}
}
