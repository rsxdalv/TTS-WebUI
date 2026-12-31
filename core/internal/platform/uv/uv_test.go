package uv

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/gpu"
	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform"
)

// TestMain makes the test binary a fake uv when it is run under that name: the
// platform runs the program it installed, so the fake has to be a real
// executable. It stops at the boundary: it creates the folders and files a real
// uv would, and records its arguments and environment.
func TestMain(m *testing.M) {
	base := strings.TrimSuffix(filepath.Base(os.Args[0]), ".exe")
	if base == "uv" {
		os.Exit(fakeUV(os.Args[1:]))
	}
	os.Exit(m.Run())
}

func fakeUV(args []string) int {
	if log := os.Getenv("UV_FAKE_LOG"); log != "" {
		f, _ := os.OpenFile(log, os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o644)
		f.WriteString(strings.Join(args, " ") + "\n")
		f.WriteString("ENV UV_NO_CONFIG=" + os.Getenv("UV_NO_CONFIG") + " UV_CACHE_DIR=" + os.Getenv("UV_CACHE_DIR") +
			" UV_PYTHON_INSTALL_DIR=" + os.Getenv("UV_PYTHON_INSTALL_DIR") + "\n")
		f.Close()
	}
	if len(args) == 0 {
		return 0
	}
	switch args[0] {
	case "--version":
		os.Stdout.WriteString("uv " + Version + "\n")
	case "python":
		if len(args) > 1 && args[1] == "find" && os.Getenv("UV_FAKE_PYTHON_STRICT") != "" {
			// Like the real `uv python find --no-python-downloads`: no answer until the install is done.
			if _, err := os.Stat(filepath.Join(os.Getenv("UV_PYTHON_INSTALL_DIR"), "cpython-"+args[2])); err != nil {
				os.Stderr.WriteString("error: No interpreter found for Python " + args[2] + "\n")
				return 2
			}
		}
		if len(args) > 1 && args[1] == "install" {
			if ms, _ := strconv.Atoi(os.Getenv("UV_FAKE_PYTHON_INSTALL_MS")); ms > 0 { // a slow download
				time.Sleep(time.Duration(ms) * time.Millisecond)
			}
			if strings.Contains(os.Getenv("UV_FAKE_FAIL"), "python-install") {
				os.Stderr.WriteString("error: download failed\n")
				return 1
			}
		}
		if len(args) > 1 && args[1] == "find" { // a warning first, as uv prints one when UV_NATIVE_TLS is set
			os.Stdout.WriteString("warning: The `UV_NATIVE_TLS` environment variable is deprecated\n")
			// The answer is UV_FAKE_PYTHON when a test sets it, else this program itself.
			exe := os.Getenv("UV_FAKE_PYTHON")
			if exe == "" {
				exe, _ = os.Executable()
			}
			os.Stdout.WriteString(exe + "\n")
			return 0
		}
		os.MkdirAll(filepath.Join(os.Getenv("UV_PYTHON_INSTALL_DIR"), "cpython-"+args[2]), 0o755)
		os.Stdout.WriteString("Installed Python " + args[2] + "\n")
	case "venv":
		dir := args[1]
		bin := "bin"
		exe := "python"
		if runtime.GOOS == "windows" {
			bin, exe = "Scripts", "python.exe"
		}
		os.MkdirAll(filepath.Join(dir, bin), 0o755)
		os.WriteFile(filepath.Join(dir, bin, exe), []byte("fake"), 0o755)
		os.Stdout.WriteString("Creating virtual environment\n")
	case "pip":
		if strings.Contains(os.Getenv("UV_FAKE_FAIL"), "pip") {
			os.Stderr.WriteString("error: no matching distribution\n")
			return 1
		}
		if len(args) > 1 && args[1] == "compile" { // the pins of the prefetch
			for i, a := range args {
				if a == "-o" && i+1 < len(args) {
					os.WriteFile(args[i+1], []byte("numpy==2.0.0\ntorch==2.14.1\nnvidia-cublas-cu12==12.4\nscipy==1.15.3\n"), 0o644)
				}
			}
			return 0
		}
		os.Stdout.WriteString("Installed packages\n")
	}
	return 0
}

// fakeArchive is a zip holding this test binary as uv(.exe).
func fakeArchive(t *testing.T) (data []byte, sum string) {
	t.Helper()
	exe, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	b, err := os.ReadFile(exe)
	if err != nil {
		t.Fatal(err)
	}
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	name := "uv"
	if runtime.GOOS == "windows" {
		name = "uv.exe"
	}
	w, _ := zw.Create("uv-pkg/" + name)
	w.Write(b)
	zw.Close()
	h := sha256.Sum256(buf.Bytes())
	return buf.Bytes(), hex.EncodeToString(h[:])
}

type fixture struct {
	t    *testing.T
	root paths.Root
	srv  *httptest.Server
	p    *Platform
	log  string
	out  *[]string
	emit platform.Emit
}

func newFixture(t *testing.T, l gpu.Label) *fixture {
	t.Helper()
	data, sum := fakeArchive(t)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Write(data)
	}))
	t.Cleanup(srv.Close)
	root, _ := paths.New(t.TempDir())
	f := &fixture{t: t, root: root, srv: srv, log: filepath.Join(t.TempDir(), "uv.log")}
	f.p = New(Options{Root: root, GPU: l, SkipPathCheck: true, Archive: &Archive{URL: srv.URL + "/uv.zip", SHA256: sum},
		Env: []string{"UV_FAKE_LOG=" + f.log}})
	var out []string
	f.out = &out
	f.emit = func(s string) { out = append(out, s) }
	return f
}

func (f *fixture) calls() []string {
	b, _ := os.ReadFile(f.log)
	var out []string
	for _, l := range strings.Split(string(b), "\n") {
		if l != "" && !strings.HasPrefix(l, "ENV ") {
			out = append(out, l)
		}
	}
	return out
}

func TestInstallMakesThePlatformAndRunsUvDirectly(t *testing.T) {
	f := newFixture(t, gpu.CPU)
	if st := f.p.Status(context.Background()); st.Ready || !strings.Contains(st.Detail, "not installed") {
		t.Fatalf("before install: %+v", st)
	}
	if err := f.p.Install(context.Background(), f.emit); err != nil {
		t.Fatalf("%v\n%s", err, strings.Join(*f.out, "\n"))
	}
	if st := f.p.Status(context.Background()); !st.Ready {
		t.Fatalf("after install: %+v", st)
	}
	s, ok := f.p.Info()
	if !ok || s.UVVersion != Version || s.Python != PythonVersion || s.GPU != "CPU" {
		t.Fatalf("platform.json = %+v", s)
	}
	calls := f.calls()
	want := "python install " + PythonVersion + " --no-bin --no-registry"
	if len(calls) < 1 || calls[len(calls)-1] != want {
		t.Fatalf("uv calls = %q, want the last to be %q", calls, want)
	}
	env, _ := os.ReadFile(f.log)
	for _, w := range []string{"UV_NO_CONFIG=1", "UV_CACHE_DIR=" + filepath.Join(f.root.Dir(), "cache"),
		"UV_PYTHON_INSTALL_DIR=" + filepath.Join(f.root.Dir(), "platforms", "uv", "python")} {
		if !strings.Contains(string(env), w) {
			t.Errorf("uv did not see %s:\n%s", w, env)
		}
	}
	if !strings.Contains(strings.Join(*f.out, "\n"), "one volume") {
		t.Errorf("the volume check said nothing:\n%s", strings.Join(*f.out, "\n"))
	}
	if f.p.GPU() != gpu.CPU {
		t.Errorf("GPU() = %v", f.p.GPU())
	}
}

func TestInstallNeedsAGPUChoice(t *testing.T) {
	f := newFixture(t, "")
	if err := f.p.Install(context.Background(), f.emit); err == nil || !strings.Contains(err.Error(), "GPU choice") {
		t.Fatalf("err = %v", err)
	}
	if _, err := os.Stat(f.p.Dir()); err == nil {
		t.Fatal("nothing may be made before the choice")
	}
}

func TestChecksumMismatchInstallsNothing(t *testing.T) {
	f := newFixture(t, gpu.CPU)
	f.p.archive.SHA256 = strings.Repeat("0", 64)
	err := f.p.Install(context.Background(), f.emit)
	if err == nil || !strings.Contains(err.Error(), "checksum mismatch") {
		t.Fatalf("err = %v", err)
	}
	if _, ok := f.p.Info(); ok {
		t.Fatal("platform.json written after a failed install")
	}
	if _, err := os.Stat(f.p.UVPath()); err == nil {
		t.Fatal("an unchecked uv was left in bin/")
	}
	if m, _ := filepath.Glob(filepath.Join(f.p.Dir(), "bin", "*")); len(m) != 0 {
		t.Fatalf("leftovers: %v", m)
	}
}

func TestCancelledDownloadLeavesNothingAndTheNextInstallCompletes(t *testing.T) {
	data, sum := fakeArchive(t)
	started := make(chan struct{})
	block := true
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Length", "99999999")
		w.Write(data[:100])
		w.(http.Flusher).Flush()
		if block {
			close(started)
			<-r.Context().Done()
			return
		}
		w.Header().Set("Content-Length", "")
	}))
	defer srv.Close()
	root, _ := paths.New(t.TempDir())
	p := New(Options{Root: root, GPU: gpu.CPU, Archive: &Archive{URL: srv.URL + "/uv.zip", SHA256: sum}})
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan error, 1)
	go func() { done <- p.Install(ctx, func(string) {}) }()
	select {
	case <-started:
	case <-time.After(5 * time.Second):
		t.Fatal("the download never started")
	}
	cancel()
	if err := <-done; err == nil {
		t.Fatal("a cancelled install reported success")
	}
	if _, ok := p.Info(); ok {
		t.Fatal("platform.json after a cancel")
	}
	if m, _ := filepath.Glob(filepath.Join(p.Dir(), "bin", "*")); len(m) != 0 {
		t.Fatalf("leftovers after cancel: %v", m)
	}
	// Run again against a server that answers properly.
	good := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.Write(data) }))
	defer good.Close()
	p = New(Options{Root: root, GPU: gpu.CPU, Archive: &Archive{URL: good.URL + "/uv.zip", SHA256: sum}})
	if err := p.Install(context.Background(), func(string) {}); err != nil {
		t.Fatalf("second install: %v", err)
	}
	if !p.Status(context.Background()).Ready {
		t.Fatal("not ready after the second install")
	}
}

func installed(t *testing.T, l gpu.Label) *fixture {
	f := newFixture(t, l)
	if err := f.p.Install(context.Background(), func(string) {}); err != nil {
		t.Fatal(err)
	}
	os.Remove(f.log)
	return f
}

func TestCreateRunsTheStepsOfTheRowAndWritesEntryJSONLast(t *testing.T) {
	if runtime.GOOS == "darwin" {
		t.Skip("the NVIDIA row does not exist on macOS")
	}
	f := installed(t, gpu.NVIDIA)
	e := platform.Entry{Package: "tts_webui_extension.bark", Name: "Bark", Own: true, Requirements: []string{"bark>=1", "scipy"}}
	if !f.p.Create(context.Background(), e, f.emit) {
		t.Fatalf("create failed:\n%s", strings.Join(*f.out, "\n"))
	}
	calls := f.calls()
	venv := filepath.Join(f.root.Dir(), ".venvs", e.Package)
	py := platform.VenvPython(f.root.Dir(), e.Package)
	cache := " --cache-dir " + filepath.Join(f.root.Dir(), "cache") + " --no-config"
	want := []string{
		"venv " + venv + " --python 3.10.11 --managed-python --no-python-downloads --allow-existing" + cache,
		"pip install --python " + py + cache + " torch==2.11.0+cu128 torchvision torchaudio==2.11.0+cu128 --index-url https://download.pytorch.org/whl/cu128",
		"pip install --python " + py + cache + " torchcodec --index-url=https://download.pytorch.org/whl/cpu",
		"pip install --python " + py + cache + " xformers==0.0.35",
	}
	if len(calls) != 5 {
		t.Fatalf("calls:\n%s", strings.Join(calls, "\n"))
	}
	for i, w := range want {
		if calls[i] != w {
			t.Errorf("call %d:\n got %s\nwant %s", i, calls[i], w)
		}
	}
	if !strings.HasPrefix(calls[4], "pip install --python "+py+cache+" --only-binary llvmlite,numba bark>=1 scipy gradio<=5.49.1 ") {
		t.Errorf("requirements call: %s", calls[4])
	}
	if s, ok := f.p.EntryInfo(e.Package); !ok || s.TorchRow != "cu128" || s.Python != "3.10.11" {
		t.Errorf("entry.json = %+v", s)
	}
	if _, err := os.Stat(filepath.Join(venv, "installing.json")); err == nil {
		t.Error("the install marker is still there")
	}
	if st := f.p.EntryStatus(context.Background(), e); !st.Installed || st.Partial {
		t.Errorf("status = %+v", st)
	}
}

// An entry with TorchCap installs the torch 2.9 sibling of its row, with the torchcodec that loads against it, and the
// requirements come after: the row's torch is in place, so the requirements (torch<2.10) do not swap it.
func TestCreateWithATorchCapInstallsTheCappedRow(t *testing.T) {
	if runtime.GOOS == "darwin" {
		t.Skip("the NVIDIA row does not exist on macOS")
	}
	f := installed(t, gpu.NVIDIA)
	e := platform.Entry{Package: "tts_webui_extension.kyutai_tts", Own: true, TorchCap: "2.9", Requirements: []string{"moshi==0.2.13"}}
	if !f.p.Create(context.Background(), e, f.emit) {
		t.Fatalf("create failed:\n%s", strings.Join(*f.out, "\n"))
	}
	calls := f.calls()
	py := platform.VenvPython(f.root.Dir(), e.Package)
	cache := " --cache-dir " + filepath.Join(f.root.Dir(), "cache") + " --no-config"
	want := []string{
		"pip install --python " + py + cache + " torch==2.9.1+cu128 torchvision torchaudio==2.9.1+cu128 --index-url https://download.pytorch.org/whl/cu128",
		"pip install --python " + py + cache + " torchcodec==0.8.1 --index-url=https://download.pytorch.org/whl/cpu",
	}
	if len(calls) != 4 { // venv, torch, torchcodec, requirements: no xformers
		t.Fatalf("calls:\n%s", strings.Join(calls, "\n"))
	}
	for i, w := range want {
		if calls[i+1] != w {
			t.Errorf("call %d:\n got %s\nwant %s", i+1, calls[i+1], w)
		}
	}
	if !strings.HasPrefix(calls[3], "pip install --python "+py+cache+" --only-binary llvmlite,numba moshi==0.2.13 ") {
		t.Errorf("requirements call: %s", calls[3])
	}
	if s, ok := f.p.EntryInfo(e.Package); !ok || s.TorchRow != "cu128-torch2.9" {
		t.Errorf("entry.json = %+v", s)
	}
}

// An entry with Overrides installs the row's torch as always and hands uv the overrides file with the requirements.
func TestCreateWithOverridesPassesThemToTheRequirementsStepOnly(t *testing.T) {
	if runtime.GOOS == "darwin" {
		t.Skip("the NVIDIA row does not exist on macOS")
	}
	f := installed(t, gpu.NVIDIA)
	e := platform.Entry{Package: "tts_webui_extension.kyutai_tts", Own: true, Overrides: []string{"torch>=2.2"}, Requirements: []string{"moshi==0.2.13"}}
	if !f.p.Create(context.Background(), e, f.emit) {
		t.Fatalf("create failed:\n%s", strings.Join(*f.out, "\n"))
	}
	calls := f.calls()
	ov := filepath.Join(f.root.Dir(), ".venvs", e.Package, "overrides.txt")
	if b, err := os.ReadFile(ov); err != nil || string(b) != "torch>=2.2\n" {
		t.Fatalf("overrides file: %q, %v", b, err)
	}
	if len(calls) != 5 { // venv, torch, torchcodec, xformers, requirements: the normal row
		t.Fatalf("calls:\n%s", strings.Join(calls, "\n"))
	}
	if !strings.Contains(calls[1], "torch==2.11.0+cu128") {
		t.Errorf("the row's torch is installed as always: %s", calls[1])
	}
	for i, c := range calls[:4] {
		if strings.Contains(c, "--override") {
			t.Errorf("call %d has the override: %s", i, c)
		}
	}
	if !strings.Contains(calls[4], " --override "+ov+" moshi==0.2.13 ") {
		t.Errorf("requirements call: %s", calls[4])
	}
	if s, ok := f.p.EntryInfo(e.Package); !ok || s.TorchRow != "cu128" {
		t.Errorf("entry.json = %+v", s)
	}
}

func TestACapThatTheRowCannotMeetFailsBeforeAnythingIsInstalled(t *testing.T) {
	f := installed(t, gpu.AMD)
	if runtime.GOOS != "linux" {
		t.Skip("the ROCm row is Linux only")
	}
	e := platform.Entry{Package: "tts_webui_extension.kyutai_tts", Own: true, TorchCap: "2.9", Requirements: []string{"moshi"}}
	if f.p.Create(context.Background(), e, f.emit) {
		t.Fatal("created on a row with no torch 2.9")
	}
	if !strings.Contains(strings.Join(*f.out, "\n"), "no torch 2.9 build") {
		t.Errorf("out:\n%s", strings.Join(*f.out, "\n"))
	}
	if c := f.calls(); len(c) != 0 {
		t.Errorf("uv ran: %v", c)
	}
}

func TestAFailedCreateIsPartialAndRunningItAgainCompletes(t *testing.T) {
	f := installed(t, gpu.Custom)
	e := platform.Entry{Package: "tts_webui_extension.x", Own: true, Requirements: []string{"x"}}
	f.p.env = append(f.p.env, "UV_FAKE_FAIL=pip")
	if f.p.Create(context.Background(), e, f.emit) {
		t.Fatal("create succeeded although pip failed")
	}
	if st := f.p.EntryStatus(context.Background(), e); st.Installed || !st.Partial {
		t.Fatalf("after a failure: %+v", st)
	}
	// A package the failed attempt left half linked must not survive into the retry.
	stale := filepath.Join(f.root.Dir(), ".venvs", e.Package, "stale-from-last-attempt")
	os.WriteFile(stale, []byte("x"), 0o644)
	f.p.env = f.p.env[:1]
	if !f.p.Create(context.Background(), e, f.emit) {
		t.Fatalf("second create failed:\n%s", strings.Join(*f.out, "\n"))
	}
	if st := f.p.EntryStatus(context.Background(), e); !st.Installed || st.Partial {
		t.Fatalf("after the second run: %+v", st)
	}
	if _, err := os.Stat(stale); err == nil {
		t.Fatal("the unfinished venv was reused instead of started again")
	}
}

func TestAnOlderVenvWithoutEntryJSONIsInstalled(t *testing.T) {
	f := installed(t, gpu.Custom)
	e := platform.Entry{Package: "tts_webui_extension.old", Own: true}
	dir := filepath.Join(f.root.Dir(), ".venvs", e.Package)
	bin, exe := "bin", "python"
	if runtime.GOOS == "windows" {
		bin, exe = "Scripts", "python.exe"
	}
	os.MkdirAll(filepath.Join(dir, bin), 0o755)
	os.WriteFile(filepath.Join(dir, bin, exe), nil, 0o755)
	if st := f.p.EntryStatus(context.Background(), e); !st.Installed {
		t.Fatalf("%+v", st)
	}
	if st := f.p.EntryStatus(context.Background(), platform.Entry{Package: "nothing", Own: true}); st.Installed || st.Partial {
		t.Fatalf("absent entry: %+v", st)
	}
}

func TestRemoveDeletesTheVenvAndSaysWhatItFreed(t *testing.T) {
	f := installed(t, gpu.Custom)
	e := platform.Entry{Package: "tts_webui_extension.rm", Own: true, Requirements: []string{"x"}}
	if !f.p.Create(context.Background(), e, f.emit) {
		t.Fatal("create")
	}
	*f.out = nil
	if !f.p.Remove(context.Background(), e, f.emit) {
		t.Fatalf("remove failed:\n%s", strings.Join(*f.out, "\n"))
	}
	if _, err := os.Stat(filepath.Join(f.root.Dir(), ".venvs", e.Package)); err == nil {
		t.Fatal("the venv is still there")
	}
	text := strings.Join(*f.out, "\n")
	for _, w := range []string{"Removed ", "Disk freed:", "wheel cache keeps"} {
		if !strings.Contains(text, w) {
			t.Errorf("missing %q in:\n%s", w, text)
		}
	}
}

func TestCommand(t *testing.T) {
	f := installed(t, gpu.Custom)
	c, err := f.p.Command(nil, []string{"uv", "--version"})
	if err != nil || c.Program != f.p.UVPath() || c.Args[0] != "--version" {
		t.Fatalf("%+v %v", c, err)
	}
	if _, err := f.p.Command(nil, []string{"python", "-V"}); err == nil {
		t.Fatal("there is no main python on this platform")
	}
	if _, err := f.p.Command(nil, []string{"npm"}); err == nil {
		t.Fatal("npm is not provided")
	}
	e := platform.Entry{Package: "tts_webui_extension.c", Own: true, Requirements: []string{"x"}}
	f.p.Create(context.Background(), e, func(string) {})
	c, err = f.p.Command(&e, []string{"python", "-m", "pip"})
	if err != nil || c.Program != platform.VenvPython(f.root.Dir(), e.Package) {
		t.Fatalf("own venv python: %+v %v", c, err)
	}
}

func TestUnpinnedPlatformIsAnError(t *testing.T) {
	if _, err := ArchiveFor("plan9", "arm"); err == nil {
		t.Fatal("an unknown OS must not fall back to another archive")
	}
	for k, a := range archives {
		if len(a.SHA256) != 64 || !strings.Contains(a.URL, "/"+Version+"/") {
			t.Errorf("%s: %+v", k, a)
		}
	}
}

// uv prints warnings on the same stream as its answer; the first line is not the path.
func TestPythonExeSkipsUvWarnings(t *testing.T) {
	f := newFixture(t, gpu.CPU)
	if err := f.p.Install(context.Background(), f.emit); err != nil {
		t.Fatal(err)
	}
	got, err := f.p.pythonExe(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if st, err := os.Stat(got); err != nil || !filepath.IsAbs(got) || st.IsDir() {
		t.Fatalf("pythonExe = %q, not the path of a file", got)
	}
}

// The torch row of a GPU choice that an entry lists: "torch_by_gpu" names the row for that choice only; every other choice
// gets its default row, and an explicit "torch" wins over the list.
func TestTorchByGPUGivesTheListedChoiceItsRowAndTheOthersTheirDefault(t *testing.T) {
	byGPU := map[string]string{string(gpu.NVIDIA): "cu130"}
	cases := []struct {
		goos string
		g    gpu.Label
		e    platform.Entry
		want string
	}{
		{"linux", gpu.NVIDIA, platform.Entry{TorchByGPU: byGPU}, "cu130"},
		{"windows", gpu.NVIDIA, platform.Entry{TorchByGPU: byGPU}, "cu130"},
		{"linux", gpu.NVIDIALegacy, platform.Entry{TorchByGPU: byGPU}, "cu126"}, // older than Turing: CUDA 13 has no kernels
		{"linux", gpu.AMD, platform.Entry{TorchByGPU: byGPU}, "rocm7.2"},
		{"linux", gpu.CPU, platform.Entry{TorchByGPU: byGPU}, "cpu"},
		{"darwin", gpu.Apple, platform.Entry{TorchByGPU: byGPU}, "pypi"}, // a Mac keeps the stock row (mps, MLX)
		// the CPU choice takes the opt-in cpu214 row when the entry lists it: torch 2.14.0+cpu, about 200 MB, not PyPI's CUDA build
		{"linux", gpu.CPU, platform.Entry{TorchByGPU: map[string]string{"NVIDIA GPU": "cu130", "CPU": "cpu214"}}, "cpu214"},
		{"windows", gpu.CPU, platform.Entry{TorchByGPU: map[string]string{"NVIDIA GPU": "cu130", "CPU": "cpu214"}}, "cpu214"},
		{"linux", gpu.AMD, platform.Entry{TorchByGPU: map[string]string{"NVIDIA GPU": "cu130", "CPU": "cpu214"}}, "rocm7.2"},
		{"linux", gpu.NVIDIA, platform.Entry{TorchRow: "cu128", TorchByGPU: byGPU}, "cu128"},
		{"linux", gpu.NVIDIA, platform.Entry{}, "cu128"},
	}
	for _, c := range cases {
		p := &Platform{goos: c.goos}
		row, err := p.rowFor(c.e, c.g)
		if err != nil || row.Name != c.want {
			t.Errorf("%s %s %+v: row %q, %v; want %s", c.goos, c.g, c.e.TorchByGPU, row.Name, err, c.want)
		}
	}
	// A row that does not exist on the OS is an error that says so; nothing falls back.
	p := &Platform{goos: "darwin"}
	if _, err := p.rowFor(platform.Entry{TorchByGPU: byGPU}, gpu.NVIDIA); err == nil || !strings.Contains(err.Error(), "cu130") {
		t.Errorf("cu130 on macOS: %v", err)
	}
}

// ACE Music Flash's venv: Python 3.13 (not the platform's 3.10.11) and the cu130 row, torch 2.14.0, with no xformers.
func TestCreateWithPython313AndTheCU130Row(t *testing.T) {
	if runtime.GOOS == "darwin" {
		t.Skip("the NVIDIA rows do not exist on macOS")
	}
	f := installed(t, gpu.NVIDIA)
	e := platform.Entry{Package: "tts_webui_extension.ace_music_flash", Own: true, Python: "3.13",
		TorchByGPU: map[string]string{string(gpu.NVIDIA): "cu130"}, Requirements: []string{"tts_webui_extension.ace_music_flash"}}
	if !f.p.Create(context.Background(), e, f.emit) {
		t.Fatalf("create failed:\n%s", strings.Join(*f.out, "\n"))
	}
	calls := f.calls()
	venv := filepath.Join(f.root.Dir(), ".venvs", e.Package)
	if !containsCall(calls, "python install 3.13 ") {
		t.Errorf("Python 3.13 is not fetched:\n%s", strings.Join(calls, "\n"))
	}
	if !containsCall(calls, "venv "+venv+" --python 3.13 --managed-python --no-python-downloads --allow-existing") {
		t.Errorf("the venv is not made with 3.13:\n%s", strings.Join(calls, "\n"))
	}
	if !containsCall(calls, "torch==2.14.0+cu130 torchvision==0.29.0 torchaudio==2.11.0 --index-url https://download.pytorch.org/whl/cu130") {
		t.Errorf("torch 2.14.0 is not installed:\n%s", strings.Join(calls, "\n"))
	}
	if containsCall(calls, "xformers") {
		t.Errorf("the cu130 row has no xformers:\n%s", strings.Join(calls, "\n"))
	}
	if s, ok := f.p.EntryInfo(e.Package); !ok || s.TorchRow != "cu130" || s.Python != "3.13" {
		t.Errorf("entry.json = %+v", s)
	}
}

func containsCall(calls []string, sub string) bool {
	for _, c := range calls {
		if strings.Contains(c, sub) {
			return true
		}
	}
	return false
}

func TestCheckVersionAcceptsThirteenAndTheMessageSaysWhatIsAllowed(t *testing.T) {
	for _, v := range []string{"3.10.11", "3.11", "3.13", "3.13.5"} {
		if err := checkVersion(v); err != nil {
			t.Errorf("%s: %v", v, err)
		}
	}
	err := checkVersion("python3.13")
	if err == nil || strings.Contains(err.Error(), "use 3.10.11 or 3.11") || !strings.Contains(err.Error(), "3.13") {
		t.Errorf("message: %v", err)
	}
}

// requirements_by_gpu: the tokens of a GPU choice's label, then those of its label and OS; a choice the entry does not list
// gets the entry's requirements alone, and the entry's own requirements stay first.
func TestRequirementsForAppendsTheListsOfTheGPUChoiceOnly(t *testing.T) {
	const acemusic = "git+https://github.com/ACE-Music/ACE-Music-V1-Flash@54cc0996633b726a1d01c7cec9e05816ef9b758e#egg=acemusic"
	by := map[string][]string{
		string(gpu.NVIDIA) + "|linux":   {acemusic + "[pytorch,vllm]", "vllm==0.34.0"},
		string(gpu.NVIDIA) + "|windows": {acemusic + "[pytorch]", "triton-windows==3.8.0.post29"},
		string(gpu.Apple):               {acemusic + "[mlx]"},
		string(gpu.NVIDIA):              {"loguru"}, // a list for the label alone goes to every OS, before the OS's own
	}
	e := platform.Entry{Requirements: []string{"ext"}, RequirementsByGPU: by}
	cases := []struct {
		goos string
		g    gpu.Label
		want []string
	}{
		{"linux", gpu.NVIDIA, []string{"ext", "loguru", acemusic + "[pytorch,vllm]", "vllm==0.34.0"}},
		{"windows", gpu.NVIDIA, []string{"ext", "loguru", acemusic + "[pytorch]", "triton-windows==3.8.0.post29"}},
		{"darwin", gpu.Apple, []string{"ext", acemusic + "[mlx]"}},
		{"linux", gpu.AMD, []string{"ext"}},
		{"linux", gpu.NVIDIALegacy, []string{"ext"}}, // a label that merely starts like "NVIDIA GPU" is another choice
		{"linux", gpu.NVIDIAKepler, []string{"ext"}},
		{"linux", gpu.CPU, []string{"ext"}},
		{"linux", gpu.Intel, []string{"ext"}},
		{"linux", gpu.Custom, []string{"ext"}},
		{"linux", gpu.Label(""), []string{"ext"}},
		{"darwin", gpu.NVIDIA, []string{"ext", "loguru"}}, // no OS list for this OS: only the label's own
	}
	for _, c := range cases {
		p := &Platform{goos: c.goos}
		got, n := p.requirementsFor(e, c.g)
		if strings.Join(got, "\n") != strings.Join(c.want, "\n") || n != len(c.want)-1 {
			t.Errorf("%s %s: %v (%d added), want %v", c.goos, c.g, got, n, c.want)
		}
	}
	// An entry without the field, and the entry itself, are left as they were.
	p := &Platform{goos: "linux"}
	if got, n := p.requirementsFor(platform.Entry{Requirements: []string{"a", "b"}}, gpu.NVIDIA); len(got) != 2 || n != 0 {
		t.Errorf("no field: %v %d", got, n)
	}
	if len(e.Requirements) != 1 {
		t.Errorf("the entry's requirements were changed: %v", e.Requirements)
	}
}

// What reaches uv: the NVIDIA venv installs the heavy packages, the AMD venv of the same entry does not.
func TestCreateInstallsRequirementsByGPUForTheChosenGPUOnly(t *testing.T) {
	if runtime.GOOS != "linux" {
		t.Skip("the keys of this test name Linux")
	}
	by := map[string][]string{string(gpu.NVIDIA) + "|linux": {"vllm==0.34.0", "https://example.com/pkg-1.0-py3-none-any.whl"}}
	for _, c := range []struct {
		g    gpu.Label
		want bool
	}{{gpu.NVIDIA, true}, {gpu.AMD, false}, {gpu.CPU, false}, {gpu.NVIDIALegacy, false}} {
		f := installed(t, c.g)
		e := platform.Entry{Package: "tts_webui_extension.ace_music_flash", Own: true, Python: "3.13",
			TorchByGPU:   map[string]string{string(gpu.NVIDIA): "cu130"},
			Requirements: []string{"tts_webui_extension.ace_music_flash"}, RequirementsByGPU: by}
		if !f.p.Create(context.Background(), e, f.emit) {
			t.Fatalf("%s: create failed:\n%s", c.g, strings.Join(*f.out, "\n"))
		}
		calls := f.calls()
		if got := containsCall(calls, "vllm==0.34.0 https://example.com/pkg-1.0-py3-none-any.whl"); got != c.want {
			t.Errorf("%s: heavy requirements installed = %v, want %v:\n%s", c.g, got, c.want, strings.Join(calls, "\n"))
		}
		// the entry's own requirement is always there, ahead of the extra ones
		if !containsCall(calls, "tts_webui_extension.ace_music_flash") {
			t.Errorf("%s: the entry's own requirement is missing:\n%s", c.g, strings.Join(calls, "\n"))
		}
		said := strings.Contains(strings.Join(*f.out, "\n"), "more requirement(s) for this GPU choice")
		if said != c.want {
			t.Errorf("%s: the stream says so = %v, want %v", c.g, said, c.want)
		}
	}
}
