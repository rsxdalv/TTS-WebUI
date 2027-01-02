package hfcache

// torch.hub's downloads, the other place an engine fetches a model on first use.
// torch 2.x (read in 2.1, 2.4, 2.9 and 2.11) writes a download to
// <name>.<32 hex>.partial next to where it goes, front to back, and moves it
// when it is whole: model weights in hub/checkpoints, a repository's zip in hub.

import (
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"time"
)

var torchPartial = regexp.MustCompile(`^(.+)\.[0-9a-f]{32}\.partial$`)

// TorchHubDir is torch.hub.get_dir() for this environment (no set_dir call):
// $TORCH_HOME/hub, where TORCH_HOME defaults to $XDG_CACHE_HOME/torch and then
// ~/.cache/torch. The variables are read as CacheDir reads them.
func TorchHubDir(env []string, root string) string {
	e := cacheEnv(env)
	home := e.expand(e.get("TORCH_HOME"))
	if e.get("TORCH_HOME") == "" {
		home = e.expand(filepath.Join(e.userCache(), "torch"))
	}
	return underRoot(filepath.Join(home, "hub"), root)
}

// TorchDownloading lists the partial files under hubDir that were written to
// within window before now, as Downloading does for the Hugging Face cache: names
// and sizes only, in hubDir and hubDir/checkpoints and nowhere else. torch keeps
// no record of the total size.
func TorchDownloading(hubDir string, now time.Time, window time.Duration) []Partial {
	out := []Partial{}
	for _, dir := range []string{hubDir, filepath.Join(hubDir, "checkpoints")} {
		files, err := os.ReadDir(dir)
		if err != nil {
			continue
		}
		for _, f := range files {
			m := torchPartial.FindStringSubmatch(f.Name())
			if m == nil {
				continue
			}
			fi, err := os.Lstat(filepath.Join(dir, f.Name()))
			if err != nil || !fi.Mode().IsRegular() || !recent(fi.ModTime(), now, window) {
				continue
			}
			out = append(out, Partial{Repo: "torch.hub/" + m[1], Bytes: fi.Size(), Modified: fi.ModTime().Unix(), ID: f.Name(), Exact: true})
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out
}
