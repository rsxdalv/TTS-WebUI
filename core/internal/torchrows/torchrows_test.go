package torchrows

import (
	"context"
	"errors"
	"reflect"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/gpu"
)

// The arguments the three old copies produced for each GPU choice (extcatalog's
// torch table, as written on 2026-11-24), kept literally so that a change to the
// table shows up here.
func TestDefaultRowsMatchTheOldTable(t *testing.T) {
	cases := []struct {
		l    gpu.Label
		goos string
		want string
	}{
		{gpu.NVIDIA, "linux", "torch==2.11.0+cu128 torchvision torchaudio==2.11.0+cu128 --index-url https://download.pytorch.org/whl/cu128"},
		{gpu.NVIDIA, "windows", "torch==2.11.0+cu128 torchvision torchaudio==2.11.0+cu128 --index-url https://download.pytorch.org/whl/cu128"},
		{gpu.CPU, "windows", "torch==2.11.0+cpu torchvision torchaudio==2.11.0 --index-url https://download.pytorch.org/whl/cpu"},
		{gpu.AMD, "linux", "torch==2.11.0 torchvision torchaudio==2.11.0 --index-url https://download.pytorch.org/whl/rocm7.2"},
		{gpu.Intel, "linux", "torch==2.11.0 torchvision torchaudio==2.11.0 --index-url https://download.pytorch.org/whl/test/xpu"},
		{gpu.Apple, "darwin", "torch==2.11.0 torchvision torchaudio==2.11.0"},
		{gpu.Custom, "linux", "torch==2.11.0 torchvision torchaudio==2.11.0"},
	}
	for _, c := range cases {
		r, err := Default(c.l, c.goos)
		if err != nil {
			t.Fatalf("%s on %s: %v", c.l, c.goos, err)
		}
		if got := strings.Join(r.InstallArgs(), " "); got != c.want {
			t.Errorf("%s on %s:\n got %s\nwant %s", c.l, c.goos, got, c.want)
		}
	}
}

func TestOnlyNVIDIAGetsXformers(t *testing.T) {
	for _, r := range Rows("linux") {
		if (r.Xformers != "") != (r.Name == "cu128") {
			t.Errorf("row %s xformers %q", r.Name, r.Xformers)
		}
	}
}

func TestChoicesPerOS(t *testing.T) {
	if got := Choices("windows"); !reflect.DeepEqual(got, []gpu.Label{gpu.NVIDIA, gpu.NVIDIALegacy, gpu.NVIDIAKepler, gpu.Apple, gpu.Intel, gpu.CPU, gpu.Custom}) {
		// Apple's default row is pypi, which exists on every OS: the choice is
		// offered (and the detector only proposes it on Apple silicon).
		t.Errorf("windows: %v", got)
	}
	if _, err := Default(gpu.AMD, "windows"); err == nil {
		t.Error("AMD on Windows has no row and must say so")
	}
	if _, err := Default(gpu.CPU, "darwin"); err != nil {
		t.Errorf("CPU on macOS uses the PyPI row: %v", err)
	}
}

func TestUnknownRowIsAnErrorListingTheRows(t *testing.T) {
	_, err := ByName("cu999", "linux")
	if err == nil || !strings.Contains(err.Error(), "cu128") {
		t.Fatalf("got %v", err)
	}
}

func TestDetect(t *testing.T) {
	none := func(string) (string, error) { return "", errors.New("not found") }
	if d := Detect(context.Background(), "windows", "amd64", none); d.Label != gpu.CPU {
		t.Errorf("no tools: %v", d)
	}
	if d := Detect(context.Background(), "darwin", "arm64", none); d.Label != gpu.Apple {
		t.Errorf("apple: %v", d)
	}
	rocm := func(n string) (string, error) {
		if n == "rocm-smi" {
			return "rocm-smi", nil
		}
		return "", errors.New("not found")
	}
	if d := Detect(context.Background(), "linux", "amd64", rocm); d.Label != gpu.AMD {
		t.Errorf("rocm: %v", d)
	}
}

func TestCu126RowIsSelectableByNameAndNeverADefault(t *testing.T) {
	r, err := ByName("cu126", "windows")
	if err != nil || r.Xformers != "" || !strings.Contains(r.Packages[0], "+cu126") {
		t.Fatalf("cu126: %+v, %v", r, err)
	}
	for _, l := range []gpu.Label{gpu.NVIDIA, gpu.CPU, gpu.AMD, gpu.Intel} {
		if d, err := Default(l, "linux"); err == nil && d.Name == "cu126" {
			t.Fatalf("%s defaults to cu126", l)
		}
	}
}

// stubSMI stands in for nvidia-smi: answers maps the --query-gpu field list to output.
func stubSMI(t *testing.T, answers map[string]string) {
	t.Helper()
	old := smiQuery
	smiQuery = func(_ context.Context, _, fields string) (string, error) {
		if out, ok := answers[fields]; ok {
			return out, nil
		}
		return "", errors.New("Field \"" + fields + "\" is not a valid field")
	}
	t.Cleanup(func() { smiQuery = old })
}

func TestDetectProposesCu126BelowTuring(t *testing.T) {
	smi := func(string) (string, error) { return "nvidia-smi", nil }
	cases := []struct {
		name    string
		answers map[string]string
		want    gpu.Label
	}{
		{"pascal by compute_cap", map[string]string{"name,compute_cap": "NVIDIA GeForce GTX 1070, 6.1\n"}, gpu.NVIDIALegacy},
		{"volta", map[string]string{"name,compute_cap": "NVIDIA TITAN V, 7.0\n"}, gpu.NVIDIALegacy},
		{"turing", map[string]string{"name,compute_cap": "NVIDIA GeForce RTX 2070, 7.5\n"}, gpu.NVIDIA},
		{"GTX 1660 is Turing", map[string]string{"name,compute_cap": "NVIDIA GeForce GTX 1660, 7.5\n"}, gpu.NVIDIA},
		{"ampere", map[string]string{"name,compute_cap": "NVIDIA GeForce RTX 3090, 8.6\n"}, gpu.NVIDIA},
		{"old driver, name says Pascal", map[string]string{"name": "NVIDIA GeForce GTX 1070\n"}, gpu.NVIDIALegacy},
		{"old driver, name says Turing", map[string]string{"name": "NVIDIA GeForce GTX 1660\n"}, gpu.NVIDIA},
		{"old driver, RTX", map[string]string{"name": "NVIDIA GeForce RTX 4070\n"}, gpu.NVIDIA},
	}
	for _, c := range cases {
		stubSMI(t, c.answers)
		if d := Detect(context.Background(), "windows", "amd64", smi); d.Label != c.want {
			t.Errorf("%s: got %v", c.name, d)
		}
	}
	stubSMI(t, map[string]string{"name,compute_cap": "NVIDIA GeForce GTX 1070, 6.1\n"})
	d := Detect(context.Background(), "windows", "amd64", smi)
	if !strings.Contains(d.Reason, "GTX 1070 (Pascal): cu128 has no kernels") {
		t.Errorf("reason: %q", d.Reason)
	}
}

func TestNVIDIALegacyInstallsCu126WithoutXformers(t *testing.T) {
	for _, goos := range []string{"windows", "linux"} {
		r, err := Default(gpu.NVIDIALegacy, goos)
		if err != nil || r.Name != "cu126" || r.Xformers != "" {
			t.Fatalf("%s: %+v, %v", goos, r, err)
		}
		if d, _ := Default(gpu.NVIDIA, goos); d.Name != "cu128" {
			t.Fatalf("NVIDIA is %s", d.Name)
		}
	}
	if _, err := Default(gpu.NVIDIALegacy, "darwin"); err == nil {
		t.Error("no cu126 on darwin")
	}
	found := 0
	for _, l := range Choices("windows") {
		if l == gpu.NVIDIA || l == gpu.NVIDIALegacy {
			found++
		}
	}
	if found != 2 {
		t.Errorf("choices %v", Choices("windows"))
	}
}

// Detect decides from the CUDA compatibility table: the main row's build, else the
// legacy row's, else CPU.
func TestDetectFollowsTheCompatibilityTable(t *testing.T) {
	smi := func(string) (string, error) { return "nvidia-smi", nil }
	cases := []struct {
		name, smiLine string
		want          gpu.Label
		reason        string // a part of the reason, if one is checked
	}{
		{"Tesla K80 (3.7): a GPU fallback that may be broken", "NVIDIA Tesla K80, 3.7", gpu.NVIDIAKepler, "best-effort fallback and may be broken; CPU is the safe choice"},
		{"Kepler 3.5: no build, use the CPU", "NVIDIA GeForce GTX 780, 3.5", gpu.CPU, "GTX 780 (Kepler, compute capability 3.5): CUDA is not supported for this card"},
		{"Kepler GT 710", "NVIDIA GeForce GT 710, 3.5", gpu.CPU, "so use the CPU"},
		{"Kepler 3.0", "NVIDIA GeForce GTX 680, 3.0", gpu.CPU, "compute capability 3.0"},
		{"Fermi", "NVIDIA GeForce GTX 580, 2.0", gpu.CPU, "no torch CUDA build has kernels for it, so CPU is proposed"},
		{"Maxwell", "NVIDIA GeForce GTX 980, 5.2", gpu.NVIDIALegacy, "GTX 980 (Maxwell): cu128 has no kernels for it, so torch cu126 is proposed"},
		{"Pascal", "NVIDIA GeForce GTX 1070, 6.1", gpu.NVIDIALegacy, ""},
		{"Volta", "NVIDIA TITAN V, 7.0", gpu.NVIDIALegacy, ""},
		{"Turing", "NVIDIA GeForce RTX 2070, 7.5", gpu.NVIDIA, ""},
		{"A100", "NVIDIA A100-SXM4-40GB, 8.0", gpu.NVIDIA, ""},
		{"RTX 3090", "NVIDIA GeForce RTX 3090, 8.6", gpu.NVIDIA, ""},
		{"RTX 4090", "NVIDIA GeForce RTX 4090, 8.9", gpu.NVIDIA, ""},
		{"H100", "NVIDIA H100 80GB HBM3, 9.0", gpu.NVIDIA, ""},
		{"B200", "NVIDIA B200, 10.0", gpu.NVIDIA, ""},
		{"RTX 5090", "NVIDIA GeForce RTX 5090, 12.0", gpu.NVIDIA, ""},
		{"nvidia-smi prints [N/A]", "NVIDIA GeForce RTX 3060, [N/A]", gpu.NVIDIA, ""},
	}
	for _, c := range cases {
		stubSMI(t, map[string]string{"name,compute_cap": c.smiLine + "\n"})
		d := Detect(context.Background(), "windows", "amd64", smi)
		if d.Label != c.want {
			t.Errorf("%s: got %v, want %s", c.name, d, c.want)
		}
		if !strings.Contains(d.Reason, c.reason) {
			t.Errorf("%s: reason %q lacks %q", c.name, d.Reason, c.reason)
		}
	}
}

// Whatever Detect proposes for a card must be a choice the OS can install, and for
// the NVIDIA ones a row whose build covers the card.
func TestDetectedNVIDIARowsCoverTheCard(t *testing.T) {
	smi := func(string) (string, error) { return "nvidia-smi", nil }
	for _, cap := range []string{"5.0", "6.1", "7.0", "7.5", "8.0", "8.6", "8.9", "9.0", "10.0", "12.0", "12.1"} {
		stubSMI(t, map[string]string{"name,compute_cap": "NVIDIA test card, " + cap + "\n"})
		d := Detect(context.Background(), "linux", "amd64", smi)
		row, err := Default(d.Label, "linux")
		if err != nil {
			t.Errorf("cap %s: %s has no row: %v", cap, d.Label, err)
			continue
		}
		b, ok := CUDABuildByTag(row.Name)
		if !ok || !b.Supports(mustCap(t, cap)) {
			t.Errorf("cap %s: row %s does not cover the card", cap, row.Name)
		}
	}
}

// Drivers too old to answer compute_cap (the last Kepler branch may be one) leave only
// the name: a Tesla K80 is the fallback row, the other Kepler cards are CPU, and the
// names that only look like Kepler keep what they had.
func TestDetectKeplerByName(t *testing.T) {
	smi := func(string) (string, error) { return "nvidia-smi", nil }
	cases := map[string]gpu.Label{
		"Tesla K80":                      gpu.NVIDIAKepler,
		"NVIDIA Tesla K40c":              gpu.CPU,
		"Tesla K20m":                     gpu.CPU,
		"NVIDIA GeForce GTX 780 Ti":      gpu.CPU,
		"NVIDIA GeForce GTX 770":         gpu.CPU,
		"NVIDIA GeForce GTX TITAN":       gpu.CPU,
		"NVIDIA GeForce GTX TITAN Black": gpu.CPU,
		"NVIDIA GeForce GT 710":          gpu.CPU,
		"NVIDIA GeForce GTX 750 Ti":      gpu.NVIDIALegacy, // Maxwell, not Kepler
		"NVIDIA GeForce GTX TITAN X":     gpu.NVIDIALegacy, // Maxwell
		"NVIDIA GeForce GTX 1070":        gpu.NVIDIALegacy,
		"NVIDIA GeForce GTX 1650":        gpu.NVIDIA,
		"NVIDIA GeForce GTX 1660":        gpu.NVIDIA,
		"NVIDIA GeForce RTX 3090":        gpu.NVIDIA,
	}
	for name, want := range cases {
		stubSMI(t, map[string]string{"name": name + "\n"})
		if d := Detect(context.Background(), "linux", "amd64", smi); d.Label != want {
			t.Errorf("%s: got %v, want %s", name, d, want)
		}
	}
}

func TestKeplerRow(t *testing.T) {
	for _, goos := range []string{"windows", "linux"} {
		r, err := Default(gpu.NVIDIAKepler, goos)
		if err != nil {
			t.Fatalf("%s: %v", goos, err)
		}
		want := "torch==2.7.1+cu118 torchvision torchaudio==2.7.1+cu118 --index-url https://download.pytorch.org/whl/cu118"
		if got := strings.Join(r.InstallArgs(), " "); got != want {
			t.Errorf("%s:\n got %s\nwant %s", goos, got, want)
		}
		if r.Xformers != "" || r.Torchcodec != "0.5.0" || r.TorchcodecArg() != "torchcodec==0.5.0" {
			t.Errorf("%s: xformers %q torchcodec %q", goos, r.Xformers, r.Torchcodec)
		}
	}
	if _, err := Default(gpu.NVIDIAKepler, "darwin"); err == nil {
		t.Error("no cu118 on darwin")
	}
	// Every other row takes the newest torchcodec, as it always did (the capped rows pin the one of torch 2.9).
	for _, r := range Rows("linux") {
		if r.Name != "cu118" && r.Cap == "" && r.TorchcodecArg() != "torchcodec" {
			t.Errorf("row %s pins torchcodec %q", r.Name, r.Torchcodec)
		}
	}
}

// Each row's packages name the torch version the row says it installs.
func TestRowPackagesNameTheirTorch(t *testing.T) {
	for _, r := range rows {
		if r.Torch == "" || !strings.HasPrefix(r.Packages[0], "torch=="+r.Torch) {
			t.Errorf("row %s: torch %q, packages %v", r.Name, r.Torch, r.Packages)
		}
	}
}

// An entry that needs torch below 2.10 (moshi) gets the sibling of the row its GPU choice gives: the same CUDA build
// with torch 2.9.1, so a Windows install keeps CUDA (PyPI's torch there is CPU-only) and a Pascal card keeps cu126.
func TestCappedRowKeepsTheBuildOfTheGPUChoice(t *testing.T) {
	cases := []struct {
		l          gpu.Label
		goos, want string
	}{
		{gpu.NVIDIA, "windows", "cu128-torch2.9"},
		{gpu.NVIDIA, "linux", "cu128-torch2.9"},
		{gpu.NVIDIALegacy, "windows", "cu126-torch2.9"},
		{gpu.CPU, "linux", "cpu-torch2.9"},
		{gpu.CPU, "darwin", "pypi-torch2.9"},
		{gpu.Apple, "darwin", "pypi-torch2.9"},
		{gpu.NVIDIAKepler, "linux", "cu118"}, // 2.7.1 is under the cap already
	}
	for _, c := range cases {
		base, err := Default(c.l, c.goos)
		if err != nil {
			t.Fatalf("%s/%s: %v", c.l, c.goos, err)
		}
		r, err := Capped(base, Cap29, c.goos)
		if err != nil || r.Name != c.want {
			t.Errorf("%s/%s: %s, %v; want %s", c.l, c.goos, r.Name, err, c.want)
			continue
		}
		if r.Xformers != "" {
			t.Errorf("%s: a capped row has no xformers (its wheel is for torch 2.11)", r.Name)
		}
		if r.Name != "cu118" && (r.Torch != Cap29Torch || r.Torchcodec != Cap29Torchcodec || !strings.HasPrefix(r.Packages[0], "torch=="+Cap29Torch)) {
			t.Errorf("%s: %+v", r.Name, r)
		}
	}
	// The CUDA build is in the wheel's version, so the index cannot hand out the PyPI (CPU-only on Windows) one.
	if r, _ := ByName("cu128-torch2.9", "windows"); r.Packages[0] != "torch==2.9.1+cu128" || r.Packages[2] != "torchaudio==2.9.1+cu128" ||
		r.IndexURL != "https://download.pytorch.org/whl/cu128" {
		t.Errorf("cu128-torch2.9: %+v", r)
	}
}

func TestCappedRowIsNeverADefaultAndHasNoRowWithoutABuild(t *testing.T) {
	for _, goos := range []string{"windows", "linux", "darwin"} {
		for _, l := range Choices(goos) {
			if d, _ := Default(l, goos); d.Cap != "" {
				t.Errorf("%s/%s defaults to the capped row %s", l, goos, d.Name)
			}
		}
	}
	for _, c := range []struct {
		l    gpu.Label
		goos string
	}{{gpu.AMD, "linux"}, {gpu.Intel, "windows"}} {
		base, _ := Default(c.l, c.goos)
		if r, err := Capped(base, Cap29, c.goos); err == nil || !strings.Contains(err.Error(), "no torch 2.9 build") {
			t.Errorf("%s: %+v, %v (no fallback to the newest torch)", c.l, r, err)
		}
	}
	base, _ := Default(gpu.NVIDIA, "linux")
	if _, err := Capped(base, "2.8", "linux"); err == nil {
		t.Error("an unknown cap is an error")
	}
	if r, err := Capped(base, "", "linux"); err != nil || r.Name != "cu128" {
		t.Errorf("no cap, no change: %+v %v", r, err)
	}
}

// The cu130 row is the opt-in build of an engine that needs torch 2.14 (ACE Music Flash with vLLM): an entry names it
// with "torch": "cu130". No GPU choice defaults to it, it carries no xformers, and it exists on Windows and Linux only.
func TestNewTorchRowIsOptInOnly(t *testing.T) {
	for _, goos := range []string{"linux", "windows"} {
		r, err := ByName(NewTorchCUDATag, goos)
		if err != nil {
			t.Fatalf("%s: %v", goos, err)
		}
		want := "torch==2.14.0+cu130 torchvision==0.29.0 torchaudio==2.11.0 --index-url https://download.pytorch.org/whl/cu130"
		if got := strings.Join(r.InstallArgs(), " "); got != want {
			t.Errorf("%s:\n got %s\nwant %s", goos, got, want)
		}
		if r.Xformers != "" || r.Cap != "" || r.Torchcodec != "" {
			t.Errorf("%s: xformers %q cap %q torchcodec %q", goos, r.Xformers, r.Cap, r.Torchcodec)
		}
		for _, l := range Choices(goos) {
			if d, err := Default(l, goos); err == nil && d.Name == NewTorchCUDATag {
				t.Errorf("%s: %s defaults to %s", goos, l, d.Name)
			}
		}
	}
	if _, err := ByName(NewTorchCUDATag, "darwin"); err == nil {
		t.Error("no cu130 build on macOS")
	}
}

// An entry that asks for the cu130 row and for torch below 2.10 asks for two things that cannot both be true: the
// cap has no sibling of this row and says so, nothing falls back to another torch.
func TestNewTorchRowHasNoCappedSibling(t *testing.T) {
	r, _ := ByName(NewTorchCUDATag, "linux")
	if _, err := Capped(r, Cap29, "linux"); err == nil {
		t.Error("torch_cap 2.9 on the cu130 row must be an error")
	}
}

// The CPU twin of the cu130 row is opt-in and names the +cpu build of every package: torch==2.14.0 alone would
// install PyPI's CUDA wheel.
func TestNewTorchCPURowIsOptInAndNamesTheCPUBuild(t *testing.T) {
	for _, goos := range []string{"linux", "windows"} {
		r, err := ByName(NewTorchCPUTag, goos)
		if err != nil {
			t.Fatalf("%s: %v", goos, err)
		}
		want := "torch==2.14.0+cpu torchvision==0.29.0+cpu torchaudio==2.11.0+cpu --index-url https://download.pytorch.org/whl/cpu"
		if got := strings.Join(r.InstallArgs(), " "); got != want {
			t.Errorf("%s:\n got %s\nwant %s", goos, got, want)
		}
		if r.Xformers != "" || r.Cap != "" {
			t.Errorf("%s: xformers %q cap %q", goos, r.Xformers, r.Cap)
		}
		for _, l := range Choices(goos) {
			if d, err := Default(l, goos); err == nil && d.Name == NewTorchCPUTag {
				t.Errorf("%s: %s defaults to %s", goos, l, d.Name)
			}
		}
	}
	if _, err := ByName(NewTorchCPUTag, "darwin"); err == nil {
		t.Error("no cpu214 build on macOS")
	}
	r, _ := ByName(NewTorchCPUTag, "linux")
	if _, err := Capped(r, Cap29, "linux"); err == nil {
		t.Error("torch_cap 2.9 on the cpu214 row must be an error")
	}
}

// The cu126 row with torch 2.14.0 is the build of the Pascal, Maxwell and Volta cards that cu130 has dropped. It is
// opt-in by name, never a default, has no xformers and no torch cap, and names the cu126 build of every package.
func TestNewCU126TorchRowIsOptInAndNamesItsBuild(t *testing.T) {
	for _, goos := range []string{"linux", "windows"} {
		r, err := ByName(NewTorchCU126Tag, goos)
		if err != nil {
			t.Fatalf("%s: %v", goos, err)
		}
		want := "torch==2.14.0+cu126 torchvision==0.29.0+cu126 torchaudio==2.11.0+cu126 --index-url https://download.pytorch.org/whl/cu126"
		if got := strings.Join(r.InstallArgs(), " "); got != want {
			t.Errorf("%s:\n got %s\nwant %s", goos, got, want)
		}
		if r.Xformers != "" || r.Cap != "" || r.Torchcodec != "" {
			t.Errorf("%s: xformers %q cap %q torchcodec %q", goos, r.Xformers, r.Cap, r.Torchcodec)
		}
		for _, l := range Choices(goos) {
			if d, err := Default(l, goos); err == nil && d.Name == NewTorchCU126Tag {
				t.Errorf("%s: %s defaults to %s", goos, l, d.Name)
			}
		}
	}
	if _, err := ByName(NewTorchCU126Tag, "darwin"); err == nil {
		t.Error("no cu126-torch214 build on macOS")
	}
}
