package hfcache

import (
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"
)

// Partial is one file the Hugging Face client is fetching right now. huggingface_hub
// writes it under <repo folder>/blobs and renames it when it is whole, as
// <etag>.incomplete (up to 1.17) or <etag>.<8 hex>.incomplete (1.18 and later); the
// etag is the file's sha256 (LFS and Xet files) or git blob id (small files).
type Partial struct {
	Repo     string `json:"repo"`     // "org/name" ("datasets/org/name" for a dataset)
	Bytes    int64  `json:"bytes"`    // what has arrived so far
	Modified int64  `json:"modified"` // unix seconds of the last write
	ID       string `json:"id"`       // the partial file's name: tells the files apart from one poll to the next
	// Exact says that Bytes is what was received, so a speed or a percentage may be
	// worked out from it. It is false only where an old client may have left holes
	// in the file and this system cannot say how much of it is really there.
	Exact bool `json:"exact"`
	// Total is the finished file's size, 0 when not known. This package does not ask
	// anyone; the caller may fill it in.
	Total int64 `json:"total,omitempty"`
}

var (
	suffixedPartial = regexp.MustCompile(`\.[0-9a-f]{8}\.incomplete$`)
	blobEtag        = regexp.MustCompile(`^([0-9a-f]{40}|[0-9a-f]{64})$`)
)

// Etag is the hash the finished blob will be named by, or "" for a file that is
// not a Hugging Face partial or whose name has none.
func (p Partial) Etag() string {
	etag, _, _ := strings.Cut(p.ID, ".")
	if !strings.HasSuffix(p.ID, ".incomplete") || !blobEtag.MatchString(etag) {
		return ""
	}
	return etag
}

// received says how much of a partial file has arrived, and whether that is exact.
//
// hf_xet up to 1.2 (and hf_transfer) write the pieces of a file out of order, so
// the file's length runs far ahead of what was received: seen with hf_xet 1.1.10,
// 646 MB long with 2 MB on disk. The blocks the file really takes are the answer
// there. A suffixed name means huggingface_hub 1.18 or later, which requires an
// hf_xet that writes from the start to the end, so the length is right.
func received(name string, fi os.FileInfo) (int64, bool) {
	if suffixedPartial.MatchString(name) {
		return fi.Size(), true
	}
	if used, ok := allocated(fi); ok {
		return min(used, fi.Size()), true
	}
	return fi.Size(), false
}

// Downloading lists the *.incomplete blobs under cacheDir that were written to
// within window before now. The window is what tells a running download from
// the leftover of one that was killed: a live download writes every few
// seconds, a dead one never does. It reads names and sizes only, never file
// contents, and never follows anything outside cacheDir (it lists exactly
// <cacheDir>/<kind>--<owner>--<name>/blobs/*.incomplete). A missing cache is
// not an error: nothing is downloading.
func Downloading(cacheDir string, now time.Time, window time.Duration) []Partial {
	out := []Partial{}
	repos, err := os.ReadDir(cacheDir)
	if err != nil {
		return out
	}
	for _, repo := range repos {
		if !repo.IsDir() || !strings.Contains(repo.Name(), "--") {
			continue
		}
		blobs := filepath.Join(cacheDir, repo.Name(), "blobs")
		files, err := os.ReadDir(blobs)
		if err != nil {
			continue
		}
		for _, f := range files {
			if !strings.HasSuffix(f.Name(), ".incomplete") {
				continue
			}
			fi, err := os.Lstat(filepath.Join(blobs, f.Name()))
			if err != nil || !fi.Mode().IsRegular() {
				continue
			}
			if !recent(fi.ModTime(), now, window) {
				continue
			}
			n, exact := received(f.Name(), fi)
			out = append(out, Partial{Repo: repoName(repo.Name()), Bytes: n, Modified: fi.ModTime().Unix(), ID: f.Name(), Exact: exact})
		}
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].Repo < out[j].Repo || (out[i].Repo == out[j].Repo && out[i].Bytes > out[j].Bytes)
	})
	return out
}

// recent says whether a last write is recent enough to be a running download.
func recent(written, now time.Time, window time.Duration) bool {
	age := now.Sub(written)
	return age <= window && age >= -window
}

// repoName turns "models--org--name" into "org/name" ("datasets--org--name" into "datasets/org/name").
func repoName(folder string) string {
	kind, rest, _ := strings.Cut(folder, "--")
	name := strings.ReplaceAll(rest, "--", "/")
	if kind == "models" {
		return name
	}
	return kind + "/" + name
}
