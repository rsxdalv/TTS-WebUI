package react_ui_backend

// Settings > Storage: how full the disk is and what the app itself takes, lightly.
//
//	GET /api/go-data/disk        -> {path, free, total, known}: the volume of the install folder; instant
//	GET /api/go-data/disk/usage  -> {folders: [{name, path, bytes, partial, inside}], bytes, partial}
//	(each of the two usage answers is kept a short while; ?fresh=1 measures again, for after a delete)
//	GET /api/go-data/disk/platforms -> {platforms: [{name, path, bytes, partial, parts: [{name, bytes}],
//	                                    models: [{dir, bytes}]}], bytes, partial}: what is in platforms/, one
//	                                    entry per platform (audiocpp, onnx, ...): its runtime and other parts,
//	                                    and the folder of each model under models/. The platform's own model
//	                                    list says which model a dir is (its "dir" field).
//
// The usage walks a short list of the app's own folders (not the whole disk), in parallel, under one time
// budget; a folder it did not finish is "partial" (the size so far, shown as "at least"). The answer is
// kept for a short while, so opening the page twice does not walk twice. Symlinks are not followed.

import (
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/hfcache"
)

func init() {
	RegisterClaim(Claim{
		Switch:   "go-disk",
		Patterns: []string{"GET /api/go-data/disk", "GET /api/go-data/disk/usage", "GET /api/go-data/disk/platforms"},
		Handler:  func(d Deps) http.Handler { return newDisk(d.Root, appEnvironment, 3*time.Second, 20*time.Second) },
	})
}

// diskFolders are the app's folders (relative to the install root) whose size is shown, in this order.
var diskFolders = []struct{ name, rel string }{
	{"Outputs", "outputs"},
	{"Data (models, chats, database)", "data"},
	{"Platforms (runtimes, models)", "platforms"},
	{"Extensions", "extensions"},
	{"Engine repos", "engine-repos"},
	{"Cache", "cache"},
	{"Temp", "temp"},
	{"Collections", "collections"},
	{"Favorites", "favorites"},
	{"Voices", "voices"},
}

type diskFolder struct {
	Name    string `json:"name"`
	Path    string `json:"path"`
	Bytes   int64  `json:"bytes"`
	Partial bool   `json:"partial,omitempty"`
	// Inside is the name of another listed folder that holds this one (its bytes are already counted there).
	Inside string `json:"inside,omitempty"`
}

type diskUsage struct {
	Folders []diskFolder `json:"folders"`
	Bytes   int64        `json:"bytes"`
	Partial bool         `json:"partial,omitempty"`
}

// dirBytes adds up the files under dir until the deadline; partial says it stopped early.
func dirBytes(dir string, deadline time.Time) (n int64, partial bool) {
	count := 0
	_ = filepath.WalkDir(dir, func(_ string, d fs.DirEntry, err error) error {
		if err != nil {
			return nil // unreadable: skipped
		}
		if count++; count%256 == 0 && time.Now().After(deadline) {
			partial = true
			return fs.SkipAll
		}
		if d.Type()&fs.ModeSymlink != 0 {
			return nil
		}
		if !d.IsDir() {
			if info, err := d.Info(); err == nil {
				n += info.Size()
			}
		}
		return nil
	})
	return n, partial
}

func within(path, dir string) bool {
	rel, err := filepath.Rel(dir, path)
	return err == nil && rel != "." && rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator))
}

func measure(root string, environment func(string) []string, budget time.Duration) diskUsage {
	deadline := time.Now().Add(budget)
	var list []diskFolder
	for _, f := range diskFolders {
		p := filepath.Join(root, f.rel)
		if st, err := os.Stat(p); err == nil && st.IsDir() {
			list = append(list, diskFolder{Name: f.name, Path: p})
		}
	}
	// The Hugging Face cache is wherever .env says; it is often outside the install folder.
	if hf := hfcache.CacheDir(environment(root), root); hf != "" {
		if st, err := os.Stat(hf); err == nil && st.IsDir() {
			list = append(list, diskFolder{Name: "Hugging Face cache", Path: hf})
		}
	}
	var wg sync.WaitGroup
	for i := range list {
		wg.Add(1)
		go func(f *diskFolder) {
			defer wg.Done()
			f.Bytes, f.Partial = dirBytes(f.Path, deadline)
		}(&list[i])
	}
	wg.Wait()
	u := diskUsage{Folders: list}
	for i := range u.Folders {
		f := &u.Folders[i]
		for _, g := range u.Folders {
			if g.Path != f.Path && within(f.Path, g.Path) {
				f.Inside = g.Name
				break
			}
		}
		if f.Inside == "" {
			u.Bytes += f.Bytes
		}
		u.Partial = u.Partial || f.Partial
	}
	sort.SliceStable(u.Folders, func(i, j int) bool { return u.Folders[i].Bytes > u.Folders[j].Bytes })
	return u
}

type diskPart struct {
	Name  string `json:"name"`
	Bytes int64  `json:"bytes"`
}

type diskModel struct {
	Dir   string `json:"dir"`
	Bytes int64  `json:"bytes"`
}

type diskPlatform struct {
	Name    string      `json:"name"`
	Path    string      `json:"path"`
	Bytes   int64       `json:"bytes"`
	Partial bool        `json:"partial,omitempty"`
	Parts   []diskPart  `json:"parts"`
	Models  []diskModel `json:"models"`
}

type platformsUsage struct {
	Platforms []diskPlatform `json:"platforms"`
	Bytes     int64          `json:"bytes"`
	Partial   bool           `json:"partial,omitempty"`
}

// entryBytes is the size of a file or of a folder, until the deadline.
func entryBytes(path string, e os.DirEntry, deadline time.Time) (int64, bool) {
	if e.Type()&fs.ModeSymlink != 0 {
		return 0, false
	}
	if e.IsDir() {
		return dirBytes(path, deadline)
	}
	if info, err := e.Info(); err == nil {
		return info.Size(), false
	}
	return 0, false
}

// measurePlatforms sizes what is under platforms/: per platform its parts (runtime, bin, catalog ...,
// every entry but models/) and each folder of models/. Nothing is known about a platform here.
func measurePlatforms(root string, budget time.Duration) platformsUsage {
	deadline := time.Now().Add(budget)
	var u platformsUsage
	base := filepath.Join(root, "platforms")
	ents, err := os.ReadDir(base)
	if err != nil {
		return u
	}
	for _, e := range ents {
		if !e.IsDir() {
			continue
		}
		pd := diskPlatform{Name: e.Name(), Path: filepath.Join(base, e.Name()), Parts: []diskPart{}, Models: []diskModel{}}
		subs, _ := os.ReadDir(pd.Path)
		for _, c := range subs {
			cp := filepath.Join(pd.Path, c.Name())
			if c.IsDir() && c.Name() == "models" {
				ms, _ := os.ReadDir(cp)
				for _, m := range ms {
					if !m.IsDir() {
						continue
					}
					n, partial := dirBytes(filepath.Join(cp, m.Name()), deadline)
					pd.Models = append(pd.Models, diskModel{Dir: m.Name(), Bytes: n})
					pd.Bytes += n
					pd.Partial = pd.Partial || partial
				}
				continue
			}
			n, partial := entryBytes(cp, c, deadline)
			if n > 0 {
				pd.Parts = append(pd.Parts, diskPart{Name: c.Name(), Bytes: n})
			}
			pd.Bytes += n
			pd.Partial = pd.Partial || partial
		}
		sort.SliceStable(pd.Parts, func(i, j int) bool { return pd.Parts[i].Bytes > pd.Parts[j].Bytes })
		sort.SliceStable(pd.Models, func(i, j int) bool { return pd.Models[i].Bytes > pd.Models[j].Bytes })
		u.Platforms = append(u.Platforms, pd)
		u.Bytes += pd.Bytes
		u.Partial = u.Partial || pd.Partial
	}
	sort.SliceStable(u.Platforms, func(i, j int) bool { return u.Platforms[i].Bytes > u.Platforms[j].Bytes })
	return u
}

func newDisk(root string, environment func(string) []string, budget, keep time.Duration) http.Handler {
	var (
		mu     sync.Mutex
		at     time.Time
		cached diskUsage
	)
	var (
		pat        time.Time
		pcached    platformsUsage
		platformsU = func() platformsUsage {
			mu.Lock()
			defer mu.Unlock()
			if pat.IsZero() || time.Since(pat) > keep {
				pcached, pat = measurePlatforms(root, budget), time.Now()
			}
			return pcached
		}
	)
	usage := func() diskUsage {
		mu.Lock()
		defer mu.Unlock()
		if at.IsZero() || time.Since(at) > keep {
			cached, at = measure(root, environment, budget), time.Now()
		}
		return cached
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Query().Get("fresh") != "" { // after something was deleted: measure again
			mu.Lock()
			at, pat = time.Time{}, time.Time{}
			mu.Unlock()
		}
		switch r.URL.Path {
		case "/api/go-data/disk":
			free, total, ok := diskSpace(root)
			writeJSONStatus(w, http.StatusOK, map[string]any{"path": root, "free": free, "total": total, "known": ok})
		case "/api/go-data/disk/usage":
			writeJSONStatus(w, http.StatusOK, usage())
		case "/api/go-data/disk/platforms":
			writeJSONStatus(w, http.StatusOK, platformsU())
		default:
			http.NotFound(w, r)
		}
	})
}
