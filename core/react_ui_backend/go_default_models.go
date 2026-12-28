package react_ui_backend

// The Model Downloader's "default models" (#461): what each Python engine would fetch by itself the first time it
// is used, listed with sizes and downloadable beforehand.
//
//	GET  /api/go-data/default-models          -> {engines: [{package_name, name, note, models: [...]}]}
//	POST /api/go-data/default-models/download {"package_name": "...", "models": [1]}
//
// The list is "default_models" of the entries in the app's extensions.json (the project root), and nothing else:
// a catalog fetched from GitHub or an entry the user pasted cannot add to it, and the request only names an engine
// and, optionally, which of its models (without "models": all that are not "optional"). Each model is one
// Hugging Face repository and a list of its files. They go where the engine looks for them:
//
//   - the Hugging Face cache (the default), in huggingface_hub's own layout (blobs/, snapshots/<commit>/, refs/),
//     so from_pretrained and hf_hub_download find them; "cache_dir" is such a cache at a folder of the engine's own;
//   - "dir": plain files in a folder under data/;
//   - "xdg_dir": plain files under XDG_CACHE_HOME, or ~/.cache (Bark).
//
// Every file is checked against the size and the checksum the Hub lists. The guards of the model-download route
// (go_model_download.go) apply: loopback only, one download at a time, the Hub from the app's environment.
//
// An engine still downloads by itself whatever is missing; this only lets the user do it first.

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha1"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"hash"
	"io"
	"io/fs"
	"net/http"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"runtime"
	"slices"
	"strconv"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/hfcache"
)

// defaultModel is one element of an entry's "default_models".
type defaultModel struct {
	Repo     string   `json:"repo"`
	Label    string   `json:"label,omitempty"`
	Optional bool     `json:"optional,omitempty"`
	Dir      string   `json:"dir,omitempty"`
	CacheDir string   `json:"cache_dir,omitempty"`
	XDGDir   string   `json:"xdg_dir,omitempty"`
	Size     int64    `json:"size"`
	Files    []string `json:"files"`
}

type defaultEngine struct {
	Package string         `json:"package_name"`
	Name    string         `json:"name"`
	Note    string         `json:"default_models_note"`
	Models  []defaultModel `json:"default_models"`
}

// cleanRelative says whether p is a plain slash-separated path below the folder it is relative to.
func cleanRelative(p string) bool {
	_, ok := hubFileName(p)
	return ok && path.Clean(p) == p
}

func (m defaultModel) check() error {
	if !hubRepoPattern.MatchString(m.Repo) || strings.Contains(m.Repo, "..") {
		return fmt.Errorf("repo %q", m.Repo)
	}
	if len(m.Files) == 0 {
		return fmt.Errorf("%s: no files", m.Repo)
	}
	for _, f := range m.Files {
		if !cleanRelative(f) {
			return fmt.Errorf("%s: file name %q", m.Repo, f)
		}
	}
	set := 0
	for _, d := range []string{m.Dir, m.CacheDir, m.XDGDir} {
		if d == "" {
			continue
		}
		set++
		if !cleanRelative(d) {
			return fmt.Errorf("%s: folder %q", m.Repo, d)
		}
	}
	if set > 1 {
		return fmt.Errorf("%s: more than one of dir, cache_dir and xdg_dir", m.Repo)
	}
	for _, d := range []string{m.Dir, m.CacheDir} {
		if d != "" && !strings.HasPrefix(d, "data/") {
			return fmt.Errorf("%s: folder %q is not under data/", m.Repo, d)
		}
	}
	return nil
}

// loadDefaultModels reads the engines that list default models from the app's extensions.json, in its order. An
// engine with a model that does not pass check is left out.
func loadDefaultModels(root string) ([]defaultEngine, error) {
	raw, err := os.ReadFile(filepath.Join(root, "extensions.json"))
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var doc struct {
		Groups json.RawMessage `json:"tabsInGroups"`
	}
	if err := json.Unmarshal(raw, &doc); err != nil {
		return nil, fmt.Errorf("extensions.json: %w", err)
	}
	var out []defaultEngine
	if len(doc.Groups) == 0 {
		return out, nil
	}
	// The groups are read one by one to keep the file's order (a map would lose it).
	dec := json.NewDecoder(bytes.NewReader(doc.Groups))
	if _, err := dec.Token(); err != nil {
		return nil, fmt.Errorf("extensions.json: %w", err)
	}
	for dec.More() {
		if _, err := dec.Token(); err != nil { // the group's name
			return nil, fmt.Errorf("extensions.json: %w", err)
		}
		var entries []defaultEngine
		if err := dec.Decode(&entries); err != nil {
			return nil, fmt.Errorf("extensions.json: %w", err)
		}
		for _, e := range entries {
			ok := len(e.Models) > 0 && e.Package != ""
			for _, m := range e.Models {
				ok = ok && m.check() == nil
			}
			if ok {
				out = append(out, e)
			}
		}
	}
	return out, nil
}

// modelPlace is where a model's files go on this computer.
type modelPlace struct {
	hfCache string // the hub cache folder, for a model kept in huggingface_hub's layout
	folder  string // else the folder that holds the files
}

func placeOf(m defaultModel, root string, env []string) modelPlace {
	switch {
	case m.Dir != "":
		return modelPlace{folder: filepath.Join(root, filepath.FromSlash(m.Dir))}
	case m.XDGDir != "":
		return modelPlace{folder: filepath.Join(xdgCacheDir(env, root), filepath.FromSlash(m.XDGDir))}
	case m.CacheDir != "":
		return modelPlace{hfCache: filepath.Join(root, filepath.FromSlash(m.CacheDir))}
	}
	return modelPlace{hfCache: hfcache.CacheDir(env, root)}
}

// xdgCacheDir is os.getenv("XDG_CACHE_HOME", ~/.cache) as an engine started in root sees it.
func xdgCacheDir(env []string, root string) string {
	vars := map[string]string{}
	for _, kv := range env {
		if k, v, ok := strings.Cut(kv, "="); ok {
			if runtime.GOOS == "windows" {
				k = strings.ToUpper(k)
			}
			vars[k] = v
		}
	}
	dir := strings.TrimSpace(vars["XDG_CACHE_HOME"])
	if dir == "" {
		home, _ := os.UserHomeDir()
		if h := vars["HOME"]; h != "" && runtime.GOOS != "windows" {
			home = h
		}
		dir = filepath.Join(home, ".cache")
	}
	if !filepath.IsAbs(dir) {
		dir = filepath.Join(root, dir)
	}
	return dir
}

// hfRepoFolder is the repository's folder in a hub cache.
func hfRepoFolder(cache, repo string) string {
	return filepath.Join(cache, "models--"+strings.ReplaceAll(repo, "/", "--"))
}

var (
	gitHashPattern = regexp.MustCompile(`^[0-9a-f]{40}$`)
	sha256Pattern  = regexp.MustCompile(`^[0-9a-f]{64}$`)
)

func isFile(p string) (size int64, ok bool) {
	st, err := os.Stat(p) // follows a snapshot's link to its blob
	if err != nil || !st.Mode().IsRegular() {
		return 0, false
	}
	return st.Size(), true
}

// modelState is "downloaded", "partial" or "missing". It looks at names only: the sizes are checked when
// downloading.
func modelState(m defaultModel, p modelPlace) string {
	folders := []string{p.folder, stagingFolder(p.folder)}
	if p.hfCache != "" {
		repo := hfRepoFolder(p.hfCache, m.Repo)
		ref, err := os.ReadFile(filepath.Join(repo, "refs", "main"))
		commit := strings.TrimSpace(string(ref))
		if err != nil || !gitHashPattern.MatchString(commit) {
			// refs/main is written last: without it, files in blobs/ are an unfinished download.
			if entries, err := os.ReadDir(filepath.Join(repo, "snapshots")); err == nil && len(entries) > 0 {
				return "partial"
			}
			return "missing"
		}
		folders = []string{filepath.Join(repo, "snapshots", commit)}
	}
	for i, folder := range folders {
		have := 0
		for _, f := range m.Files {
			if _, ok := isFile(filepath.Join(folder, filepath.FromSlash(f))); ok {
				have++
			}
		}
		switch {
		case have == len(m.Files) && i == 0:
			return "downloaded"
		case have > 0:
			return "partial"
		}
	}
	return "missing"
}

type defaultModelRow struct {
	Label    string `json:"label,omitempty"`
	Repo     string `json:"repo"`
	Size     int64  `json:"size"`
	Files    int    `json:"files"`
	Optional bool   `json:"optional,omitempty"`
	State    string `json:"state"`
	Where    string `json:"where"`
}

type defaultEngineRow struct {
	Package string            `json:"package_name"`
	Name    string            `json:"name"`
	Note    string            `json:"note,omitempty"`
	Models  []defaultModelRow `json:"models"`
}

func listDefaultModels(w http.ResponseWriter, root string, env []string, visitor bool) {
	engines, err := loadDefaultModels(root)
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, err.Error())
		return
	}
	rows := []defaultEngineRow{}
	for _, e := range engines {
		row := defaultEngineRow{Package: e.Package, Name: e.Name, Note: e.Note}
		for _, m := range e.Models {
			p := placeOf(m, root, env)
			where := "Hugging Face cache"
			switch {
			case m.Dir != "":
				where = m.Dir
			case m.CacheDir != "":
				where = m.CacheDir
			case m.XDGDir != "":
				where = filepath.ToSlash(p.folder)
				if visitor { // the full folder has the owner's user name in it
					where = "the cache folder, under " + m.XDGDir
				}
			}
			row.Models = append(row.Models, defaultModelRow{Label: m.Label, Repo: m.Repo, Size: m.Size,
				Files: len(m.Files), Optional: m.Optional, State: modelState(m, p), Where: where})
		}
		rows = append(rows, row)
	}
	writeJSONStatus(w, http.StatusOK, map[string]any{"engines": rows})
}

// chooseDefaultModels reads a download request. No "models" means every model that is not optional.
func chooseDefaultModels(root string, raw []byte) (defaultEngine, []defaultModel, int, error) {
	var in struct {
		Package string `json:"package_name"`
		Models  []int  `json:"models"`
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&in); err != nil || dec.More() {
		return defaultEngine{}, nil, http.StatusBadRequest, errors.New(`body must be {"package_name": "...", "models": [0]}`)
	}
	engines, err := loadDefaultModels(root)
	if err != nil {
		return defaultEngine{}, nil, http.StatusInternalServerError, err
	}
	i := slices.IndexFunc(engines, func(e defaultEngine) bool { return e.Package == in.Package })
	if i < 0 {
		return defaultEngine{}, nil, http.StatusNotFound, fmt.Errorf("no default models are listed for %q", in.Package)
	}
	e := engines[i]
	var chosen []defaultModel
	if len(in.Models) == 0 {
		for _, m := range e.Models {
			if !m.Optional {
				chosen = append(chosen, m)
			}
		}
	}
	slices.Sort(in.Models)
	for _, n := range slices.Compact(in.Models) {
		if n < 0 || n >= len(e.Models) {
			return defaultEngine{}, nil, http.StatusBadRequest, fmt.Errorf("%s has no model number %s", e.Package, strconv.Itoa(n))
		}
		chosen = append(chosen, e.Models[n])
	}
	return e, chosen, 0, nil
}

// hubWanted is one file to fetch.
type hubWanted struct {
	model  int
	name   string
	size   int64
	commit string
	etag   string // the name the Hub cache gives the content: sha256 for LFS files, else git's blob hash
	lfs    bool
}

// hashOf is the hash whose hex sum is etag.
func (f hubWanted) hashOf() hash.Hash {
	if f.lfs {
		return sha256.New()
	}
	h := sha1.New()
	fmt.Fprintf(h, "blob %d\x00", f.size)
	return h
}

// lookUpModels asks the Hub for every chosen model's files, so that the total is known and a file that is gone is
// reported before anything is downloaded.
func lookUpModels(ctx context.Context, client *http.Client, endpoint string, models []defaultModel, out ndjsonOut) ([]hubWanted, map[string]hubModel, error) {
	listings := map[string]hubModel{}
	var wanted []hubWanted
	for i, m := range models {
		model, ok := listings[m.Repo]
		if !ok {
			out.line("Looking up %s", m.Repo)
			var err error
			if model, err = hubListing(ctx, client, endpoint, m.Repo, ""); err != nil {
				return nil, nil, err
			}
			if !gitHashPattern.MatchString(model.SHA) {
				return nil, nil, fmt.Errorf("the Hub did not name a revision for %s", m.Repo)
			}
			listings[m.Repo] = model
		}
		for _, name := range m.Files {
			j := slices.IndexFunc(model.Siblings, func(s hubSibling) bool { return s.Name == name })
			if j < 0 {
				return nil, nil, fmt.Errorf("%s no longer has the file %s: the app's list is out of date, let the engine download on first use", m.Repo, name)
			}
			s := model.Siblings[j]
			if s.Size == nil || *s.Size < 0 {
				return nil, nil, fmt.Errorf("the Hub gave no size for %s/%s", m.Repo, name)
			}
			f := hubWanted{model: i, name: name, size: *s.Size, commit: model.SHA, etag: s.BlobID}
			if s.LFS != nil {
				f.etag, f.lfs = s.LFS.SHA256, true
			}
			if (f.lfs && !sha256Pattern.MatchString(f.etag)) || (!f.lfs && !gitHashPattern.MatchString(f.etag)) {
				return nil, nil, fmt.Errorf("the Hub gave no checksum for %s/%s", m.Repo, name)
			}
			wanted = append(wanted, f)
		}
	}
	return wanted, listings, nil
}

// fetchChecked downloads into part, and fails when the size or the checksum is not the Hub's. On failure part is
// removed.
func fetchChecked(ctx context.Context, client *http.Client, repo, fileURL, part string, f hubWanted, progress func(int64)) error {
	h := f.hashOf()
	if _, err := fetchPart(ctx, client, repo, fileURL, "", part, f.size, h, progress); err != nil {
		return err
	}
	if got := hex.EncodeToString(h.Sum(nil)); got != f.etag {
		os.Remove(part)
		return errors.New("the checksum of the download does not match the Hub's")
	}
	return nil
}

// stagingFolder is where a model folder that does not exist yet is filled. Several engines take the folder's
// existence for "the model is there", so it appears only when it is complete.
func stagingFolder(folder string) string {
	return filepath.Join(filepath.Dir(folder), "."+filepath.Base(folder)+".downloading")
}

// symlink is os.Symlink; a test replaces it to take the path of a system without links.
var symlink = os.Symlink

// putInCache makes one file of a revision present in a hub cache, the way huggingface_hub lays it out: the content
// in blobs/<etag>, and snapshots/<commit>/<name> linking to it. Where links cannot be made (Windows without
// developer mode) the snapshot holds the file itself, which is also what huggingface_hub does there.
func putInCache(ctx context.Context, client *http.Client, cache, repo, fileURL string, f hubWanted, progress func(int64)) (fetched bool, err error) {
	folder := hfRepoFolder(cache, repo)
	pointer := filepath.Join(folder, "snapshots", f.commit, filepath.FromSlash(f.name))
	if n, ok := isFile(pointer); ok && n == f.size {
		return false, nil
	}
	blob := filepath.Join(folder, "blobs", f.etag)
	for _, d := range []string{filepath.Dir(pointer), filepath.Dir(blob)} {
		if err := os.MkdirAll(d, 0o755); err != nil {
			return false, err
		}
	}
	had := true
	if n, ok := isFile(blob); !ok || n != f.size {
		had = false
		// A name of our own: the engine may be fetching the same file into <etag>.incomplete.
		var id [4]byte
		if _, err := rand.Read(id[:]); err != nil {
			return false, err
		}
		part := blob + "." + hex.EncodeToString(id[:]) + ".incomplete"
		if err := fetchChecked(ctx, client, repo, fileURL, part, f, progress); err != nil {
			return false, err
		}
		if err := os.Rename(part, blob); err != nil {
			os.Remove(part)
			return false, err
		}
	}
	if err := os.Remove(pointer); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return false, err
	}
	target, err := filepath.Rel(filepath.Dir(pointer), blob)
	if err != nil {
		return false, err
	}
	if symlink(target, pointer) == nil {
		return !had, nil
	}
	if !had {
		return true, os.Rename(blob, pointer)
	}
	return false, copyFile(blob, pointer) // the blob may be another revision's too
}

func copyFile(from, to string) error {
	in, err := os.Open(from)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.Create(to + ".part")
	if err != nil {
		return err
	}
	_, err = io.Copy(out, in)
	if cerr := out.Close(); err == nil {
		err = cerr
	}
	if err == nil {
		err = os.Rename(to+".part", to)
	}
	if err != nil {
		os.Remove(to + ".part")
	}
	return err
}

// linkKnownBlobs adds to the revision's snapshot every file of the listing whose content the cache holds already.
// refs/main is about to name this revision: files fetched earlier for an older one stay findable, offline too.
// Where there are no links there are no blobs to link (putInCache moved them), and nothing is done.
func linkKnownBlobs(cache, repo, commit string, listing hubModel) {
	folder := hfRepoFolder(cache, repo)
	for _, s := range listing.Siblings {
		etag := s.BlobID
		if s.LFS != nil {
			etag = s.LFS.SHA256
		}
		name, ok := hubFileName(s.Name)
		if !ok || (!gitHashPattern.MatchString(etag) && !sha256Pattern.MatchString(etag)) {
			continue
		}
		blob := filepath.Join(folder, "blobs", etag)
		pointer := filepath.Join(folder, "snapshots", commit, filepath.FromSlash(name))
		if _, ok := isFile(blob); !ok {
			continue
		}
		if _, err := os.Lstat(pointer); !errors.Is(err, fs.ErrNotExist) {
			continue
		}
		target, err := filepath.Rel(filepath.Dir(pointer), blob)
		if err == nil && os.MkdirAll(filepath.Dir(pointer), 0o755) == nil {
			_ = symlink(target, pointer)
		}
	}
}

// downloadDefaults fetches the files of the chosen models, one model after the other.
func downloadDefaults(ctx context.Context, client *http.Client, endpoint, root string, env []string, models []defaultModel, out ndjsonOut) error {
	wanted, listings, err := lookUpModels(ctx, client, endpoint, models, out)
	if err != nil {
		return err
	}
	var total, doneBytes int64
	for _, f := range wanted {
		total += f.size
	}
	out.line("%d files, %s", len(wanted), humanBytes(total))

	n := 0
	for i, m := range models {
		place := placeOf(m, root, env)
		folder, staged := place.folder, false
		if folder != "" {
			if _, err := os.Stat(folder); errors.Is(err, fs.ErrNotExist) {
				folder, staged = stagingFolder(folder), true
			}
			out.line("%s into %s", m.Repo, place.folder)
		} else {
			out.line("%s into the Hugging Face cache %s", m.Repo, place.hfCache)
		}
		commit := ""
		for _, f := range wanted {
			if f.model != i {
				continue
			}
			commit = f.commit
			n++
			segs := strings.Split(f.name, "/")
			for j := range segs {
				segs[j] = url.PathEscape(segs[j])
			}
			fileURL := endpoint + "/" + m.Repo + "/resolve/" + f.commit + "/" + strings.Join(segs, "/")
			report := func(fileDone int64) {
				out.send(map[string]any{"progress": hubProgress{File: f.name, FileDone: fileDone, FileTotal: f.size, Done: doneBytes + fileDone, Total: total, FilesDone: n - 1, FilesTotal: len(wanted)}})
			}
			out.line("[%d/%d] %s (%s)", n, len(wanted), f.name, humanBytes(f.size))
			fetched := true
			if place.hfCache != "" {
				fetched, err = putInCache(ctx, client, place.hfCache, m.Repo, fileURL, f, report)
			} else {
				target := filepath.Join(folder, filepath.FromSlash(f.name))
				if size, ok := isFile(target); ok && size == f.size {
					fetched = false
				} else if err = os.MkdirAll(filepath.Dir(target), 0o755); err == nil {
					if err = fetchChecked(ctx, client, m.Repo, fileURL, target+".part", f, report); err == nil {
						err = os.Rename(target+".part", target)
					}
				}
			}
			if err != nil {
				return fmt.Errorf("%s: %w", f.name, err)
			}
			if !fetched {
				out.line("%s: already there", f.name)
			}
			doneBytes += f.size
			out.send(map[string]any{"progress": hubProgress{File: f.name, FileDone: f.size, FileTotal: f.size, Done: doneBytes, Total: total, FilesDone: n, FilesTotal: len(wanted)}})
		}
		switch {
		case staged:
			if err := os.Rename(folder, place.folder); err != nil {
				return fmt.Errorf("the files are in %s but could not be moved to %s: %w", folder, place.folder, err)
			}
		case place.hfCache != "":
			linkKnownBlobs(place.hfCache, m.Repo, commit, listings[m.Repo])
			// Last, so that an unfinished model never looks like a complete one, offline too.
			refs := filepath.Join(hfRepoFolder(place.hfCache, m.Repo), "refs")
			if err := os.MkdirAll(refs, 0o755); err != nil {
				return err
			}
			if err := os.WriteFile(filepath.Join(refs, "main"), []byte(commit), 0o644); err != nil {
				return err
			}
		}
	}
	out.line("Done")
	return nil
}
