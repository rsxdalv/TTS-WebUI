package audiocpp

import (
	"fmt"
	"strings"
)

// Version is the audio.cpp release this platform installs. It is pinned: a newer
// release is a reviewed change of this file, never "latest".
const Version = "v0.9.9"

// The builds are rows, like the torch rows of the uv platform: the user picks one
// when the platform is installed. CPU runs anywhere; Vulkan needs a GPU driver
// with Vulkan (NVIDIA, AMD and Intel all ship one); CUDA needs an NVIDIA GPU and
// driver, and downloads NVIDIA's runtime libraries as a second archive. Not run:
// Vulkan or CUDA on a machine without such a driver.
const (
	RowCPU    = "cpu"
	RowVulkan = "vulkan"
	RowCUDA   = "cuda"
)

// Rows lists the rows with what each costs to download (the zip's size, MB).
var Rows = []Row{
	{Name: RowCPU, Label: "CPU", ApproxMB: 42, Detail: "runs on any machine"},
	{Name: RowVulkan, Label: "Vulkan (GPU)", ApproxMB: 59, Detail: "needs a GPU driver with Vulkan"},
	{Name: RowCUDA, Label: "CUDA 12.4 (NVIDIA GPU)", ApproxMB: 1086, Detail: "needs an NVIDIA GPU"},
}

// Row is one build of the audio.cpp server.
type Row struct {
	Name     string `json:"name"`
	Label    string `json:"label"`
	ApproxMB int    `json:"approx_mb"`
	Detail   string `json:"detail"`
}

// RowNames is the rows' names as a message lists them: "cpu, vulkan, cuda".
func RowNames() string {
	names := make([]string, len(Rows))
	for i, r := range Rows {
		names[i] = r.Name
	}
	return strings.Join(names, ", ")
}

// ValidRow reports whether name is a row.
func ValidRow(name string) bool {
	for _, r := range Rows {
		if r.Name == name {
			return true
		}
	}
	return false
}

// Archive is a release asset and the sha256 GitHub lists for it. The checksum comes from the
// publisher that serves the file: it catches a corrupt or swapped download, not a compromised
// release. There is no signature check, here or for the model files and bundles.
type Archive struct {
	URL    string
	SHA256 string
	Size   int64
	// Extra are further archives the build needs, unpacked into the same folder (the CUDA
	// runtime libraries).
	Extra []Archive
}

// The digests are the `digest` fields of the assets of release v0.9.9
// (https://api.github.com/repos/0xShug0/audio.cpp/releases/tags/v0.9.9), read on
// 2026-12-22. Both zips were also downloaded, hashed to the same values and run on a CPU
// without AVX-512, the Vulkan and CUDA ones on a GTX 1070. The older digests are in git history.
//
// These are the "-portable" builds, which pick the CPU instructions at run time. The plain
// ones are built for the CPU of the release runner: the v0.9.9 CPU server executes AVX-512
// and dies with an illegal instruction on a CPU without it (seen on a real run).
// Only the Windows x64 builds are pinned: the Linux and macOS ones were not run, and a
// pin nobody ran is not offered. ROCm and Windows arm64 are not pinned either.
//
// CUDA is the 12.4 line, which still knows the GTX 10 series (CUDA 13 dropped it). The
// 13.3 build is not pinned (it cannot be run on that card), and the 12.4 one was not run
// on an RTX 50 card.
var archives = map[string]Archive{
	"windows/amd64/cpu":    {release("windows-x64-cpu-portable.zip"), "ff5bd6f59d5ab11b765f0b1253df74da63b4edf153845d68064ddfa2decc410f", 42075187, nil},
	"windows/amd64/vulkan": {release("windows-x64-vulkan-portable.zip"), "99e8a05111441e504b9c3df7a4f8c4a3d79abc3fd2c4ea14e50d09e11718295f", 59411087, nil},
	"windows/amd64/cuda": {release("windows-x64-cuda12.4.zip"), "76410953f6097e766d4d2c7898839da9de444da4ce47e0853f9caeca9c512645", 479185945, []Archive{
		{URL: releaseBase + "audio-" + Version + "-cudart-windows-x64-cuda12.4.zip", SHA256: "e395a4bbbb25222abc8af420d5cc29f8dedd0795a23ee3bd675c737572338dc4", Size: 607273675},
	}},
}

const releaseBase = "https://github.com/0xShug0/audio.cpp/releases/download/" + Version + "/"

func release(asset string) string {
	return releaseBase + "audio-" + Version + "-bin-" + asset
}

// ArchiveFor is the pinned archive for an OS, an architecture and a row. An
// unsupported combination is an error, never a different archive.
func ArchiveFor(goos, goarch, row string) (Archive, error) {
	if !ValidRow(row) {
		return Archive{}, fmt.Errorf("audio.cpp build %q is not one of %s", row, RowNames())
	}
	a, ok := archives[goos+"/"+goarch+"/"+row]
	if !ok {
		return Archive{}, fmt.Errorf("no pinned audio.cpp %s build for %s/%s (only Windows x64 is pinned in this version)", Version, goos, goarch)
	}
	return a, nil
}
