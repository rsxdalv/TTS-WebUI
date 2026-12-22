package torchrows

import (
	"fmt"
	"sort"
	"strings"
)

// The CUDA compatibility table: which NVIDIA cards each CUDA build of the PyTorch
// wheels has kernels for, and which torch versions each build's index carries.
//
// It is data, measured, not remembered. Both columns drift (cu128 stopped at
// torch 2.11.0; CUDA 13 builds dropped Maxwell, Pascal and Volta), so the tests
// below fail when a row of rows points at a torch version its build does not have.
//
// Measured on 2026-12-09 from https://download.pytorch.org/whl/<tag>/torch/, the
// cp310 wheels for Linux x86_64 and Windows (the venvs run Python 3.10):
//
//   - Cubins: the architecture list compiled into torch/lib/libtorch_python.so (the
//     string torch.cuda.get_arch_list() returns), read with scripts/torch-arch-list.py.
//     It was the same for every torch version measured of a tag: cu126 2.11.0, 2.13.0,
//     2.14.1; cu128 2.11.0; cu129 2.13.0; cu130 2.11.0, 2.13.0, 2.14.1; cu132 2.13.0; cu118 2.7.1.
//   - Torch: the versions from 2.11.0 up that the index lists for the tag. cu118 is the
//     exception: its index ends at 2.7.1, the torch of the Kepler row.
//
// Kepler, measured the same way on older wheels (cp310, torch 1.11.0 to 2.7.1, tags cu102,
// cu113, cu116, cu117, cu118): none carries sm_35. They carry sm_37, so an older torch
// (cu118, up to 2.7.1: the NVIDIAKepler row) runs a Tesla K80 (3.7) but not the common
// Kepler cards, which are 3.5 (GTX 770/780/Titan, GT 710/730, K20/K40): a 3.7 cubin does not run on a 3.5 card.
// A torch old enough to carry sm_35 has no cp310 wheel, and the venvs run Python 3.10.
//
// Not in the table, because it was not measured: the minimum NVIDIA driver of each
// build, and whether xformers has a wheel for it (only cu128 does today).

// Cap is a CUDA compute capability, 8.6 for an RTX 3090.
type Cap struct{ Major, Minor int }

func (c Cap) String() string { return fmt.Sprintf("%d.%d", c.Major, c.Minor) }

// ParseCap reads a compute capability such as "8.6", the form nvidia-smi
// --query-gpu=compute_cap prints. ok is false for anything else.
func ParseCap(s string) (Cap, bool) {
	var c Cap
	if n, err := fmt.Sscanf(strings.TrimSpace(s), "%d.%d", &c.Major, &c.Minor); n != 2 || err != nil {
		return Cap{}, false
	}
	return c, true
}

// CUDABuild is one CUDA flavour of the PyTorch wheels: an index
// https://download.pytorch.org/whl/<Tag>.
type CUDABuild struct {
	Tag  string // "cu126": the index folder and the local version of the wheels
	CUDA string // "12.6"
	// Cubins are the architectures the wheels carry machine code (SASS) for, as
	// compute capabilities: sm_86 is 8.6.
	Cubins []Cap
	// Torch lists the torch versions the index has, from 2.11.0 up.
	Torch []string
}

// Supports reports whether a card of this compute capability runs the build's
// kernels natively. A cubin built for X.y runs on X.z for z >= y, never on another
// major: an sm_80 cubin serves an A100 (8.0), an RTX 3090 (8.6) and an RTX 4090
// (8.9); sm_60 serves a GTX 1070 (6.1) too.
//
// PTX the wheels may also carry is not counted: a card that needs it runs slowly,
// or not at all, and nothing here should send a user to that.
func (b CUDABuild) Supports(c Cap) bool {
	for _, k := range b.Cubins {
		if k.Major == c.Major && k.Minor <= c.Minor {
			return true
		}
	}
	return false
}

// HasTorch reports whether the build's index carries this torch version ("2.13.0").
func (b CUDABuild) HasTorch(version string) bool {
	for _, v := range b.Torch {
		if v == version {
			return true
		}
	}
	return false
}

// CUDABuilds is the table, newest CUDA first. cu128 is the build of the main
// NVIDIA row, cu126 the one of the legacy row.
var CUDABuilds = []CUDABuild{
	{
		Tag: "cu132", CUDA: "13.2",
		Cubins: caps(7.5, 8.0, 8.6, 9.0, 10.0, 12.0),
		Torch:  []string{"2.12.0", "2.12.1", "2.13.0", "2.14.0", "2.14.1"},
	},
	{
		Tag: "cu130", CUDA: "13.0",
		Cubins: caps(7.5, 8.0, 8.6, 9.0, 10.0, 12.0),
		Torch:  []string{"2.11.0", "2.12.0", "2.12.1", "2.13.0", "2.14.0", "2.14.1"},
	},
	{
		// A gap: it carries 2.12.1 and 2.13.0, but neither 2.12.0 nor 2.14.x.
		Tag: "cu129", CUDA: "12.9",
		Cubins: caps(7.5, 8.0, 8.6, 9.0, 10.0, 12.0),
		Torch:  []string{"2.11.0", "2.12.1", "2.13.0"},
	},
	{
		// The index ends at torch 2.11.0.
		Tag: "cu128", CUDA: "12.8",
		Cubins: caps(7.5, 8.0, 8.6, 9.0, 10.0, 12.0),
		Torch:  []string{"2.11.0"},
	},
	{
		// The last build with Maxwell, Pascal and Volta. No Blackwell: an RTX 50xx
		// (12.0) or a B200 (10.0) needs cu128 or newer.
		Tag: "cu126", CUDA: "12.6",
		Cubins: caps(5.0, 6.0, 7.0, 7.5, 8.0, 8.6, 9.0),
		Torch:  []string{"2.11.0", "2.12.0", "2.12.1", "2.13.0", "2.14.0", "2.14.1"},
	},
	{
		// The last build with Kepler, and only 3.7: sm_37 runs a Tesla K80, not the 3.5
		// cards. The index ends at torch 2.7.1, which is all this entry lists: it is here
		// for the NVIDIAKepler row, not as a build for a current torch.
		Tag: "cu118", CUDA: "11.8",
		Cubins: caps(3.7, 5.0, 6.0, 7.0, 7.5, 8.0, 8.6, 9.0),
		Torch:  []string{"2.7.1"},
	},
}

// caps writes compute capabilities the way people say them (8.6). The minor is one
// digit, which holds for every NVIDIA architecture so far (12.0, 10.0, 8.9).
func caps(v ...float64) []Cap {
	out := make([]Cap, len(v))
	for i, f := range v {
		major := int(f)
		out[i] = Cap{major, int((f-float64(major))*10 + 0.5)}
	}
	return out
}

// CUDABuildByTag is the table entry for a tag such as "cu128".
func CUDABuildByTag(tag string) (CUDABuild, bool) {
	for _, b := range CUDABuilds {
		if b.Tag == tag {
			return b, true
		}
	}
	return CUDABuild{}, false
}

// BuildsFor lists the CUDA builds that run a card natively and carry the torch
// version, newest CUDA first. Empty means there is none: a card older than
// Maxwell, or a torch version the card's builds do not have. Choosing among
// several is the caller's policy: the newest needs the newest NVIDIA driver, the
// oldest the least.
func BuildsFor(c Cap, torchVersion string) []CUDABuild {
	var out []CUDABuild
	for _, b := range CUDABuilds {
		if b.Supports(c) && b.HasTorch(torchVersion) {
			out = append(out, b)
		}
	}
	return out
}

// Tags is the tags of builds, for messages.
func Tags(builds []CUDABuild) string {
	t := make([]string, len(builds))
	for i, b := range builds {
		t[i] = b.Tag
	}
	sort.Strings(t)
	return strings.Join(t, ", ")
}
