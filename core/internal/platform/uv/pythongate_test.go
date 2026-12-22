package uv

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/gpu"
	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
)

func TestWaitForPython(t *testing.T) {
	// No gate (Create: Python is already installed): no wait.
	if err := waitForPython(context.Background()); err != nil {
		t.Fatalf("no gate: %v", err)
	}

	// The gate holds until the Python task ends.
	ctx, g := withPythonGate(context.Background())
	got := make(chan error, 1)
	go func() { got <- waitForPython(ctx) }()
	select {
	case err := <-got:
		t.Fatalf("returned before Python was installed: %v", err)
	case <-time.After(50 * time.Millisecond):
	}
	g.finish(nil)
	if err := <-got; err != nil {
		t.Fatalf("after a good install: %v", err)
	}
	g.finish(errors.New("late")) // only the first call counts
	if err := waitForPython(ctx); err != nil {
		t.Fatalf("a second finish changed the answer: %v", err)
	}

	// A failed Python install is the answer, not a hang.
	ctx, g = withPythonGate(context.Background())
	g.finish(errors.New("download failed"))
	if err := waitForPython(ctx); err == nil || !strings.Contains(err.Error(), "download failed") {
		t.Fatalf("want the install's error, got %v", err)
	}

	// A cancelled run does not wait forever.
	ctx, _ = withPythonGate(context.Background())
	ctx, cancel := context.WithCancel(ctx)
	cancel()
	if err := waitForPython(ctx); !errors.Is(err, context.Canceled) {
		t.Fatalf("want context.Canceled, got %v", err)
	}
}

// The race that failed a first install on Linux: ffmpeg is a .tar.xz, which is
// unpacked with the platform's Python, and Install fetches Python and ffmpeg at
// the same time. When the ffmpeg download ended first the unpack failed ("needs the
// platform's Python") and its failure cancelled the Python install ("signal:
// killed"). Here Python takes 700 ms and the tool is there at once; `uv python find`
// answers like the real one, nothing until the install is done.
func TestInstallUnpacksATarXZToolOnlyAfterPythonIsInstalled(t *testing.T) {
	python := realPython(t) // unpacking is done by a real Python's tarfile
	tool, srv := tarXZTool(t, python)

	data, sum := fakeArchive(t)
	uvSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.Write(data) }))
	defer uvSrv.Close()

	newPlatform := func(extraEnv ...string) *Platform {
		root, _ := paths.New(t.TempDir())
		return New(Options{Root: root, GPU: gpu.CPU, SkipPathCheck: true, Client: srv.Client(), Tools: []Tool{tool},
			Archive: &Archive{URL: uvSrv.URL + "/uv.zip", SHA256: sum},
			Env:     append([]string{"UV_FAKE_PYTHON=" + python, "UV_FAKE_PYTHON_STRICT=1", "UV_FAKE_PYTHON_INSTALL_MS=700"}, extraEnv...)})
	}

	p := newPlatform()
	var lines []string
	if err := p.Install(context.Background(), func(l string) { lines = append(lines, l) }); err != nil {
		t.Fatalf("install: %v\n%s", err, strings.Join(lines, "\n"))
	}
	if _, err := os.Stat(filepath.Join(p.ToolsDir(), "fftool", "bin", "fftool")); err != nil {
		t.Fatalf("the tool was not unpacked: %v", err)
	}
	if _, err := os.Stat(filepath.Join(p.PythonDir(), "cpython-"+PythonVersion)); err != nil {
		t.Fatalf("Python was not installed: %v", err)
	}

	// When Python itself fails, the run ends with that error and does not hang on the gate.
	p = newPlatform("UV_FAKE_FAIL=python-install")
	done := make(chan error, 1)
	go func() { done <- p.Install(context.Background(), func(string) {}) }()
	select {
	case err := <-done:
		if err == nil || !strings.Contains(err.Error(), "uv python install") {
			t.Fatalf("want the Python install's error first, got %v", err)
		}
	case <-time.After(20 * time.Second):
		t.Fatal("Install hung after Python failed")
	}
}

func realPython(t *testing.T) string {
	t.Helper()
	for _, name := range []string{"python3", "python"} {
		if p, err := exec.LookPath(name); err == nil {
			if exec.Command(p, "-c", "import tarfile, lzma").Run() == nil {
				return p
			}
		}
	}
	t.Skip("no Python with tarfile and lzma on this machine")
	return ""
}

// tarXZTool serves a tiny .tar.xz (made with Python) as a tool called fftool.
func tarXZTool(t *testing.T, python string) (Tool, *httptest.Server) {
	t.Helper()
	dir := t.TempDir()
	archive := filepath.Join(dir, "fftool.tar.xz")
	script := `
import io, sys, tarfile
with tarfile.open(sys.argv[1], "w:xz") as t:
    data = b"#!/bin/sh\n"
    i = tarfile.TarInfo("top/bin/fftool"); i.size = len(data); i.mode = 0o755
    t.addfile(i, io.BytesIO(data))
`
	if out, err := exec.Command(python, "-I", "-c", script, archive).CombinedOutput(); err != nil {
		t.Fatalf("making the archive: %v: %s", err, out)
	}
	b, err := os.ReadFile(archive)
	if err != nil {
		t.Fatal(err)
	}
	h := sha256.Sum256(b)
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.Write(b) }))
	t.Cleanup(srv.Close)
	return Tool{Name: "fftool", Version: "1", Strip: 1, Archive: Archive{srv.URL + "/fftool.tar.xz", hex.EncodeToString(h[:])},
		Path: []string{"bin"}, Probe: "bin/fftool"}, srv
}
