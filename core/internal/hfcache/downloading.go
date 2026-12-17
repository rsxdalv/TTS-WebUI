package hfcache

import (
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

// Partial is one file the Hugging Face client is fetching right now: huggingface_hub
// writes it as <repo folder>/blobs/<hash>.incomplete and renames it when it is whole.
type Partial struct {
	Repo     string `json:"repo"`     // "org/name" ("datasets/org/name" for a dataset)
	Bytes    int64  `json:"bytes"`    // what has arrived so far; the total is not known without asking the Hub
	Modified int64  `json:"modified"` // unix seconds of the last write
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
			if age := now.Sub(fi.ModTime()); age > window || age < -window {
				continue
			}
			out = append(out, Partial{Repo: repoName(repo.Name()), Bytes: fi.Size(), Modified: fi.ModTime().Unix()})
		}
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].Repo < out[j].Repo || (out[i].Repo == out[j].Repo && out[i].Bytes > out[j].Bytes)
	})
	return out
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
