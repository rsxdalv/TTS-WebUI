// Package torchrows is the torch table (D29): the one place that says which torch,
// CUDA and xformers versions an install uses. A row is a torch build (a CUDA
// version, ROCm, CPU, ...). Every GPU choice has one default row per OS; an
// entry may name another row, and every extra row is several GB that venvs on
// other rows cannot share by hardlink, so the table says how big a row is.
package torchrows

import (
	"context"
	"fmt"
	"os/exec"
	"runtime"
	"sort"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/gpu"
)

// The versions.
const (
	TorchVersion  = "2.11.0"
	CUDAVersion   = "12.8"
	CUDATag       = "cu128"
	LegacyCUDATag = "cu126" // the build of the NVIDIALegacy row: Maxwell, Pascal and Volta
	KeplerCUDATag = "cu118" // the build of the NVIDIAKepler row: the last with sm_37 (a Tesla K80)
	// KeplerTorchVersion is the newest torch on cu118 (the index ends there), and
	// KeplerTorchcodec the torchcodec that loads against it: 0.5.0 decodes audio with torch
	// 2.7.1, while 0.11.0 and newer fail with an undefined symbol (checked 2026-12-09).
	KeplerTorchVersion = "2.7.1"
	KeplerTorchcodec   = "0.5.0"
	ROCmTag            = "rocm7.2" // ROCM_VERSION_TAG["2.11.0"]
	XformersVersion    = "0.0.35"  // NVIDIA only

	// The cu130 row is not the default of any GPU choice: it is the build of an engine that needs a newer torch
	// than the app's own (ACE Music Flash: torch 2.14 with vLLM; its pyproject pins these three for Windows).
	// An entry asks for it with "torch": "cu130" (and "python": "3.13" on Windows, where the vLLM wheel is cp313).
	NewTorchCUDATag = "cu130"
	NewTorchVersion = "2.14.0"
	NewTorchvision  = "0.29.0"
	NewTorchaudio   = "2.11.0" // torchaudio has no 2.14: 2.11.0 is what the ACE pyproject pins with it
	// NewTorchCPUTag is the CPU build of the same torch 2.14.0: for an engine that needs torch>=2.14 on a machine
	// with no GPU (ACE Music Flash's portable Transformers baseline). The local version +cpu has to be named:
	// "torch==2.14.0" alone is satisfied by PyPI's CUDA build, which drags in about 4.5 GB of nvidia-* wheels
	// (checked 2026-12-12 with uv pip install into a fresh venv).
	NewTorchCPUTag = "cpu214"

	// NewTorchCU126Tag is the CUDA 12.6 build of torch 2.14.0, for the Pascal, Maxwell and Volta cards that the cu130
	// row has dropped. Opt-in by "torch": "cu126-torch214" for an engine that needs torch 2.14 on such a card. Its
	// index carries 2.14.0 (cudabuilds.go).
	NewTorchCU126Tag = "cu126-torch214"

	// TorchcodecIndex is where torchcodec comes from on every row.
	TorchcodecIndex = "https://download.pytorch.org/whl/cpu"

	// Cap29 is the value of an entry's "torch_cap" that asks for torch 2.9 (a package that says torch<2.10,
	// like Kyutai's moshi). Cap29Torch is what that installs and Cap29Torchcodec the torchcodec that loads
	// against it (0.8.x is the torchcodec line of torch 2.9; 0.8.1 imported with 2.9.1 on 2026-12-10).
	Cap29           = "2.9"
	Cap29Torch      = "2.9.1"
	Cap29Torchcodec = "0.8.1"
)

// Row is one torch build.
type Row struct {
	Name  string // "cu128", "cpu", "rocm7.2", "xpu", "pypi"
	Torch string // the torch version the row installs
	// Torchcodec pins the torchcodec that goes with this row's torch; "" takes the newest.
	Torchcodec string
	Packages   []string // torch, torchvision, torchaudio with their pins
	IndexURL   string   // "" means the default index
	// Xformers is the requirement installed after torch ("" = none).
	Xformers string
	// Cap and Base mark a row that exists for the entries that ask for an older torch ("torch_cap": Cap): it is
	// the sibling of the row named Base, the same build of CUDA (or CPU) with the older torch. Such a row is never a
	// default of a GPU choice; Capped finds it.
	Cap, Base string
	// OS lists the GOOS values the row exists for.
	OS []string
	// ApproxMB is a rough download size, shown so that picking a second row is a
	// visible cost. It is an estimate, not a measurement.
	ApproxMB int
}

var rows = []Row{
	{
		Name: CUDATag, Torch: TorchVersion,
		Packages: []string{"torch==" + TorchVersion + "+" + CUDATag, "torchvision",
			"torchaudio==" + TorchVersion + "+" + CUDATag},
		IndexURL: "https://download.pytorch.org/whl/" + CUDATag,
		Xformers: "xformers==" + XformersVersion,
		OS:       []string{"windows", "linux"},
		ApproxMB: 3500,
	},
	{
		// The last CUDA build that still carries Pascal (sm_61; Maxwell and Volta too).
		// A GTX 1070 reports the cu128 build as unsupported; torch 2.11.0+cu126 ran a
		// matrix multiply on it (P6). It is the default of the gpu.NVIDIALegacy choice
		// (cards below compute capability 7.5, which Detect proposes for them), and an
		// entry can ask for it with "torch": "cu126" in extensions.json. No xformers:
		// its wheel is for cu128.
		Name: LegacyCUDATag, Torch: TorchVersion,
		Packages: []string{"torch==" + TorchVersion + "+" + LegacyCUDATag, "torchvision",
			"torchaudio==" + TorchVersion + "+" + LegacyCUDATag},
		IndexURL: "https://download.pytorch.org/whl/" + LegacyCUDATag,
		OS:       []string{"windows", "linux"},
		ApproxMB: 3000,
	},
	{
		// A best-effort GPU fallback for a Tesla K80 (3.7), which no current torch has
		// kernels for: torch 2.7.1 on cu118, the newest on that index. It may be broken:
		// engines are written for torch 2.11, and nothing here has run on a K80. It is the
		// default of the gpu.NVIDIAKepler choice only. No xformers.
		Name: KeplerCUDATag, Torch: KeplerTorchVersion, Torchcodec: KeplerTorchcodec,
		Packages: []string{"torch==" + KeplerTorchVersion + "+" + KeplerCUDATag, "torchvision",
			"torchaudio==" + KeplerTorchVersion + "+" + KeplerCUDATag},
		IndexURL: "https://download.pytorch.org/whl/" + KeplerCUDATag,
		OS:       []string{"windows", "linux"},
		ApproxMB: 3000,
	},
	{
		Name: "cpu", Torch: TorchVersion,
		Packages: []string{"torch==" + TorchVersion + "+cpu", "torchvision", "torchaudio==" + TorchVersion},
		IndexURL: "https://download.pytorch.org/whl/cpu",
		OS:       []string{"windows", "linux"},
		ApproxMB: 400,
	},
	{
		Name: "rocm" + strings.TrimPrefix(ROCmTag, "rocm"), Torch: TorchVersion,
		Packages: []string{"torch==" + TorchVersion, "torchvision", "torchaudio==" + TorchVersion},
		IndexURL: "https://download.pytorch.org/whl/" + ROCmTag,
		OS:       []string{"linux"},
		ApproxMB: 6000,
	},
	{
		Name: "xpu", Torch: TorchVersion,
		Packages: []string{"torch==" + TorchVersion, "torchvision", "torchaudio==" + TorchVersion},
		IndexURL: "https://download.pytorch.org/whl/test/xpu",
		OS:       []string{"windows", "linux"},
		ApproxMB: 2500,
	},
	{
		Name: "pypi", Torch: TorchVersion,
		Packages: []string{"torch==" + TorchVersion, "torchvision", "torchaudio==" + TorchVersion},
		OS:       []string{"windows", "linux", "darwin"},
		ApproxMB: 900,
	},
	{
		// CUDA 13.0 with torch 2.14.0: for an engine that needs a newer torch than the app's (ACE Music Flash, whose
		// vLLM 0.33 (Windows) and 0.34 (Linux) are built for it). Opt-in by "torch": "cu130", never a default. No
		// xformers (its wheel is for cu128). No Pascal, Maxwell or Volta: CUDA 13 builds dropped them, so a card
		// below Turing stays on its own row and cannot run this one. The index carries 2.14.0 (cudabuilds.go).
		Name: NewTorchCUDATag, Torch: NewTorchVersion,
		Packages: []string{"torch==" + NewTorchVersion + "+" + NewTorchCUDATag, "torchvision==" + NewTorchvision,
			"torchaudio==" + NewTorchaudio},
		IndexURL: "https://download.pytorch.org/whl/" + NewTorchCUDATag,
		OS:       []string{"windows", "linux"},
		ApproxMB: 4500,
	},
	{
		// CPU build of torch 2.14.0, opt-in by "torch": "cpu214" (or "torch_by_gpu": {"CPU": "cpu214"}); never a
		// default. About 200 MB of wheels instead of the CUDA build's 4.5 GB. Windows and Linux only: macOS has no
		// CPU index and Apple silicon runs MLX.
		Name: NewTorchCPUTag, Torch: NewTorchVersion,
		Packages: []string{"torch==" + NewTorchVersion + "+cpu", "torchvision==" + NewTorchvision + "+cpu",
			"torchaudio==" + NewTorchaudio + "+cpu"},
		IndexURL: "https://download.pytorch.org/whl/cpu",
		OS:       []string{"windows", "linux"},
		ApproxMB: 400,
	},
	{
		// The cu128 row with torch 2.9.1, for a package that needs torch<2.10. The CUDA build matters on Windows:
		// the PyPI torch there is CPU-only, which is what an install gets when the requirements are left to
		// replace the row's torch (checked 2026-12-10: with the cu128 or cpu row's 2.11.0 in place, uv pip install
		// moshi swaps it for the PyPI wheel).
		Name: CUDATag + "-torch" + Cap29, Cap: Cap29, Base: CUDATag,
		Torch: Cap29Torch, Torchcodec: Cap29Torchcodec,
		Packages: []string{"torch==" + Cap29Torch + "+" + CUDATag, "torchvision",
			"torchaudio==" + Cap29Torch + "+" + CUDATag},
		IndexURL: "https://download.pytorch.org/whl/" + CUDATag,
		OS:       []string{"windows", "linux"},
		ApproxMB: 3500,
	},
	{
		// The cu126 (Pascal, Maxwell, Volta) row with torch 2.9.1.
		Name: LegacyCUDATag + "-torch" + Cap29, Cap: Cap29, Base: LegacyCUDATag,
		Torch: Cap29Torch, Torchcodec: Cap29Torchcodec,
		Packages: []string{"torch==" + Cap29Torch + "+" + LegacyCUDATag, "torchvision",
			"torchaudio==" + Cap29Torch + "+" + LegacyCUDATag},
		IndexURL: "https://download.pytorch.org/whl/" + LegacyCUDATag,
		OS:       []string{"windows", "linux"},
		ApproxMB: 3000,
	},
	{
		Name: "cpu-torch" + Cap29, Cap: Cap29, Base: "cpu",
		Torch: Cap29Torch, Torchcodec: Cap29Torchcodec,
		Packages: []string{"torch==" + Cap29Torch + "+cpu", "torchvision", "torchaudio==" + Cap29Torch + "+cpu"},
		IndexURL: "https://download.pytorch.org/whl/cpu",
		OS:       []string{"windows", "linux"},
		ApproxMB: 400,
	},
	{
		// macOS (and any OS on the PyPI row): the default index has torch 2.9.1.
		Name: "pypi-torch" + Cap29, Cap: Cap29, Base: "pypi",
		Torch: Cap29Torch, Torchcodec: Cap29Torchcodec,
		Packages: []string{"torch==" + Cap29Torch, "torchvision", "torchaudio==" + Cap29Torch},
		OS:       []string{"windows", "linux", "darwin"},
		ApproxMB: 900,
	},
	{
		// The cu126 build with torch 2.14.0: the one an engine that needs torch 2.14 takes on a Pascal, Maxwell or Volta
		// card, which the cu130 row cannot run. Opt-in, never a default. No xformers (its wheel is for cu128).
		Name: NewTorchCU126Tag, Torch: NewTorchVersion,
		Packages: []string{"torch==" + NewTorchVersion + "+" + LegacyCUDATag, "torchvision==" + NewTorchvision + "+" + LegacyCUDATag,
			"torchaudio==" + NewTorchaudio + "+" + LegacyCUDATag},
		IndexURL: "https://download.pytorch.org/whl/" + LegacyCUDATag,
		OS:       []string{"windows", "linux"},
		ApproxMB: 3000,
	},
}

// Rows are the table's rows for an OS, in table order.
func Rows(goos string) []Row {
	var out []Row
	for _, r := range rows {
		if r.has(goos) {
			out = append(out, r)
		}
	}
	return out
}

func (r Row) has(goos string) bool {
	for _, o := range r.OS {
		if o == goos {
			return true
		}
	}
	return false
}

// ByName is the row with that name on that OS. An unknown name is an error that
// lists the rows, never a fallback.
func ByName(name, goos string) (Row, error) {
	for _, r := range Rows(goos) {
		if r.Name == name {
			return r, nil
		}
	}
	var names []string
	for _, r := range Rows(goos) {
		names = append(names, r.Name)
	}
	sort.Strings(names)
	return Row{}, fmt.Errorf("unknown torch row %q on %s (rows: %s)", name, goos, strings.Join(names, ", "))
}

// Capped is the row an entry with "torch_cap": cap installs instead of r, the row its GPU choice gives: the sibling
// of r with the older torch (the same CUDA build, so a Pascal card keeps cu126 and a Windows install keeps CUDA).
// A row whose torch is already under the cap (the Kepler row, 2.7.1) is returned as it is. A row with no sibling
// (ROCm, XPU: no 2.9 wheels are listed for them) is an error that says so; nothing falls back to the newest torch.
func Capped(r Row, cap, goos string) (Row, error) {
	if cap == "" {
		return r, nil
	}
	if cap != Cap29 {
		return Row{}, fmt.Errorf("unknown torch_cap %q (supported: %s)", cap, Cap29)
	}
	if r.Cap == cap || r.Name == KeplerCUDATag {
		return r, nil
	}
	for _, c := range Rows(goos) {
		if c.Cap == cap && c.Base == r.Name {
			return c, nil
		}
	}
	return Row{}, fmt.Errorf("no torch %s build in the table for the %s row on %s: an engine that needs torch %s runs on the NVIDIA (CUDA 12.8 or 12.6), CPU and macOS rows",
		cap, r.Name, goos, cap)
}

// Default is the row a GPU choice installs on an OS. A choice that has no build
// for the OS is an error (AMD on Windows, Apple off macOS).
func Default(l gpu.Label, goos string) (Row, error) {
	var name string
	switch l {
	case gpu.NVIDIA:
		name = CUDATag
	case gpu.NVIDIALegacy:
		name = LegacyCUDATag
	case gpu.NVIDIAKepler:
		name = KeplerCUDATag
	case gpu.CPU:
		name = "cpu"
		if goos == "darwin" {
			name = "pypi"
		}
	case gpu.AMD:
		name = "rocm" + strings.TrimPrefix(ROCmTag, "rocm")
	case gpu.Intel:
		name = "xpu"
	case gpu.Apple, gpu.Custom:
		name = "pypi"
	default:
		return Row{}, fmt.Errorf("unsupported GPU choice %q", l)
	}
	r, err := ByName(name, goos)
	if err != nil {
		return Row{}, fmt.Errorf("%s has no torch build for %s: %w", l, goos, err)
	}
	return r, nil
}

// Choices are the GPU choices that have a default row on an OS.
func Choices(goos string) []gpu.Label {
	var out []gpu.Label
	for _, l := range []gpu.Label{gpu.NVIDIA, gpu.NVIDIALegacy, gpu.NVIDIAKepler, gpu.AMD, gpu.Apple, gpu.Intel, gpu.CPU, gpu.Custom} {
		if _, err := Default(l, goos); err == nil {
			out = append(out, l)
		}
	}
	return out
}

// InstallArgs is what follows `uv pip install` to install the row's torch.
func (r Row) InstallArgs() []string {
	args := append([]string(nil), r.Packages...)
	if r.IndexURL != "" {
		args = append(args, "--index-url", r.IndexURL)
	}
	return args
}

// TorchcodecArg is the requirement that installs the row's torchcodec: the newest, or
// the one pinned for the row's torch.
func (r Row) TorchcodecArg() string {
	if r.Torchcodec == "" {
		return "torchcodec"
	}
	return "torchcodec==" + r.Torchcodec
}

// Detected is what Detect found.
type Detected struct {
	Label  gpu.Label
	Reason string // what was seen, shown to the user next to the proposal
}

// Detect proposes a GPU choice for this machine. It looks for the vendor tools
// that ship with the drivers; it never installs anything. With nothing found the
// proposal is CPU, and the user is asked all the same.
func Detect(ctx context.Context, goos, goarch string, look func(string) (string, error)) Detected {
	if look == nil {
		look = exec.LookPath
	}
	if goos == "darwin" && goarch == "arm64" {
		return Detected{gpu.Apple, "Apple silicon"}
	}
	if p, err := look("nvidia-smi"); err == nil {
		if d, ok := detectNVIDIA(ctx, p); ok {
			return d
		}
	}
	if goos == "linux" {
		if _, err := look("rocm-smi"); err == nil {
			return Detected{gpu.AMD, "rocm-smi found"}
		}
	}
	return Detected{gpu.CPU, "no supported GPU found"}
}

// smiQuery runs nvidia-smi with a --query-gpu list; a var so tests can stand in.
var smiQuery = func(ctx context.Context, smi, fields string) (string, error) {
	out, err := exec.CommandContext(ctx, smi, "--query-gpu="+fields, "--format=csv,noheader").Output()
	return string(out), err
}

// detectNVIDIA reads the first GPU. It decides from the compute capability
// nvidia-smi reports (compute_cap, drivers since about 2022) and the CUDA
// compatibility table (cudabuilds.go); when the driver is too old to answer, from
// the card's name.
func detectNVIDIA(ctx context.Context, smi string) (Detected, bool) {
	if out, err := smiQuery(ctx, smi, "name,compute_cap"); err == nil {
		line := strings.TrimSpace(strings.SplitN(out, "\n", 2)[0])
		if i := strings.LastIndex(line, ","); i > 0 {
			name, cap := strings.TrimSpace(line[:i]), strings.TrimSpace(line[i+1:])
			if name != "" {
				return detectByCap(name, cap), true
			}
		}
	}
	if out, err := smiQuery(ctx, smi, "name"); err == nil {
		if name := strings.TrimSpace(strings.SplitN(out, "\n", 2)[0]); name != "" {
			switch {
			case gpu.NameIsTeslaK80(name):
				return keplerFallback(name), true
			case gpu.NameIsOtherKepler(name):
				return noKeplerBuild(name, "3.0 or 3.5"), true
			case gpu.NameBelowCU128(name):
				return legacy(name, "older than Turing"), true
			}
			return Detected{gpu.NVIDIA, name}, true
		}
	}
	return Detected{}, false
}

// detectByCap proposes the row whose CUDA build has kernels for the card: the main
// row's, else the legacy row's, else none. A card no build covers (Kepler) gets CPU,
// not a torch that reports CUDA as available and then fails on the first kernel.
// A capability that is not a number (nvidia-smi prints [N/A] on some setups) is not
// held against the card: it gets the main row, as it always did.
func detectByCap(name, cap string) Detected {
	c, ok := ParseCap(cap)
	if !ok {
		return Detected{gpu.NVIDIA, name}
	}
	if main, ok := CUDABuildByTag(CUDATag); ok && main.Supports(c) {
		return Detected{gpu.NVIDIA, name}
	}
	if old, ok := CUDABuildByTag(LegacyCUDATag); ok && old.Supports(c) {
		return legacy(name, gpu.Family(cap))
	}
	if k, ok := CUDABuildByTag(KeplerCUDATag); ok && k.Supports(c) {
		return keplerFallback(name)
	}
	if gpu.Family(cap) == "Kepler" {
		return noKeplerBuild(name, cap)
	}
	return Detected{gpu.CPU, fmt.Sprintf("%s (compute capability %s): no torch CUDA build has kernels for it, so CPU is proposed", name, cap)}
}

// keplerFallback is the proposal for a Tesla K80: GPU, said to be a fallback that may
// be broken.
func keplerFallback(name string) Detected {
	return Detected{gpu.NVIDIAKepler, fmt.Sprintf("%s (Kepler, compute capability 3.7): only an older torch (%s on %s) has kernels for it. "+
		"That is a best-effort fallback and may be broken; CPU is the safe choice", name, KeplerTorchVersion, KeplerCUDATag)}
}

// noKeplerBuild is the proposal for a Kepler card of compute capability 3.0 or 3.5: CPU,
// with why. No torch CUDA build has kernels for it, the oldest wheels carry only 3.7.
func noKeplerBuild(name, cap string) Detected {
	return Detected{gpu.CPU, fmt.Sprintf("%s (Kepler, compute capability %s): CUDA is not supported for this card. "+
		"No PyTorch build has kernels for it any more (the oldest still carry only 3.7, a Tesla K80), so use the CPU", name, cap)}
}

func legacy(name, family string) Detected {
	return Detected{gpu.NVIDIALegacy, fmt.Sprintf("%s (%s): "+CUDATag+" has no kernels for it, so torch %s is proposed", name, family, LegacyCUDATag)}
}

// DetectHere is Detect for this machine.
func DetectHere(ctx context.Context) Detected {
	return Detect(ctx, runtime.GOOS, runtime.GOARCH, nil)
}
