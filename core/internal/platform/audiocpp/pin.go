package audiocpp

import "fmt"

// Version is the audio.cpp release this platform installs. It is pinned: a newer
// release is a reviewed change of this file, never "latest".
const Version = "v0.9.9"

// The builds are rows, like the torch rows of the uv platform: the user picks one
// when the platform is installed. CPU runs anywhere; Vulkan needs a GPU driver
// with Vulkan (NVIDIA, AMD and Intel all ship one). Not run: Vulkan on a machine
// without such a driver, and whether it is faster than CPU.
const (
	RowCPU    = "cpu"
	RowVulkan = "vulkan"
)

// Rows lists the rows with what each costs to download (the zip's size, MB).
var Rows = []Row{
	{Name: RowCPU, Label: "CPU", ApproxMB: 40, Detail: "runs on any machine"},
	{Name: RowVulkan, Label: "Vulkan (GPU)", ApproxMB: 92, Detail: "needs a GPU driver with Vulkan"},
}

// Row is one build of the audio.cpp server.
type Row struct {
	Name     string `json:"name"`
	Label    string `json:"label"`
	ApproxMB int    `json:"approx_mb"`
	Detail   string `json:"detail"`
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
}

// The digests are the `digest` fields of the assets of release v0.9.9
// (https://api.github.com/repos/0xShug0/audio.cpp/releases/tags/v0.9.9), read on
// 2026-12-22; the CPU zip was also downloaded and hashed to the same value. The older digests it replaces are in git history. Only
// the Windows x64 builds are pinned: the Linux and macOS ones were not run, and a
// pin nobody ran is not offered. CUDA, ROCm and Windows arm64 are not pinned either.
var archives = map[string]Archive{
	"windows/amd64/cpu":    {release("windows-x64-cpu.zip"), "a1c073ad7432b6be30cea5c0067faeb474f53464fcc0bbc9a615c4bb1debfd52", 40423811},
	"windows/amd64/vulkan": {release("windows-x64-vulkan.zip"), "5e85e515f4d0e61bc4ed531633ace5c424e9ff502e826f8a1d202cba3dd91d2b", 92304926},
}

func release(asset string) string {
	return "https://github.com/0xShug0/audio.cpp/releases/download/" + Version + "/audio-" + Version + "-bin-" + asset
}

// ArchiveFor is the pinned archive for an OS, an architecture and a row. An
// unsupported combination is an error, never a different archive.
func ArchiveFor(goos, goarch, row string) (Archive, error) {
	if !ValidRow(row) {
		return Archive{}, fmt.Errorf("audio.cpp build %q is not one of cpu, vulkan", row)
	}
	a, ok := archives[goos+"/"+goarch+"/"+row]
	if !ok {
		return Archive{}, fmt.Errorf("no pinned audio.cpp %s build for %s/%s (only Windows x64 is pinned in this version)", Version, goos, goarch)
	}
	return a, nil
}
