package react_ui_backend

// Model Downloader (extension_model_downloader) in Go, so the page works with
// no Python, no Gradio and no extension venv:
//
//	POST /api/go-data/model-download  {"model_type": "whisper", "repo": "openai/whisper-small", "token": ""}
//
// It does what the extension's snapshot_download call did: every file of the
// repository goes to data/models/<model_type>/<repo with "/" as "__", ":" as "_"
// and "." as "_">, under the install root. The answer is NDJSON, as the install
// routes: {"line": "..."} per message, {"progress": {...}} while a file comes in,
// and a last {"done": true, "ok": bool, "path": "data/models/..."}.
//
// What it will and will not do (CONTRACTS.md section 6 lists it as a named
// exception, because it writes below the install root and uses the network):
//
//   - only on this computer (a loopback Host), JSON only, one string-fields
//     body: nothing but model_type, repo and token is read;
//   - the repository name and the model type are checked against a short
//     pattern, the file names the Hub lists are checked one by one (no "..", no
//     drive letters, nothing absolute), and every target is checked to be inside
//     the model folder, so a hostile listing cannot write elsewhere;
//   - the Hub is huggingface.co, or HF_ENDPOINT from the environment the app
//     runs with (as huggingface_hub reads it): never an address from the request;
//   - the token is sent to that host only, as a Bearer header, for this request.
//     It is not stored, not logged and not in any answer. Go does not forward
//     it to a different host after a redirect (the CDN gets none);
//   - one download at a time (409 for a second one); closing the page stops it
//     and removes the partial file.
//
// A file that is already there with the size the Hub gives is kept; anything
// else is fetched again from the start (there is no resume).

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/share"
)

func init() {
	RegisterClaim(Claim{
		Switch: "go-model-download",
		Patterns: []string{"POST /api/go-data/model-download", "GET /api/go-data/default-models",
			"POST /api/go-data/default-models/download"},
		LocalOnly: []string{"POST /api/go-data/model-download", "POST /api/go-data/default-models/download"},
		Handler:   func(d Deps) http.Handler { return newModelDownload(d.Root, appEnvironment, nil) },
	})
}

const (
	hubDefaultEndpoint = "https://huggingface.co"
	maxHubFiles        = 10000
	maxHubListing      = 32 << 20
)

var (
	hubRepoPattern = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._-]{0,95}(/[A-Za-z0-9][A-Za-z0-9._-]{0,95})?$`)
	hubTypePattern = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$`)
	hubTokenBad    = regexp.MustCompile(`[\s\x00-\x1f\x7f]`)
)

// modelFolderName is the folder name the extension used for a repository.
func modelFolderName(repo string) string {
	return strings.NewReplacer("/", "__", ":", "_", ".", "_").Replace(repo)
}

// hubFileName checks a file name from the Hub's listing and returns it as a
// slash-separated relative path.
func hubFileName(name string) (string, bool) {
	if name == "" || len(name) > 1024 || strings.ContainsAny(name, "\\:\x00") || strings.HasPrefix(name, "/") {
		return "", false
	}
	for _, seg := range strings.Split(name, "/") {
		if seg == "" || seg == "." || seg == ".." || strings.ContainsAny(seg, "\r\n") {
			return "", false
		}
	}
	return name, true
}

type hubSibling struct {
	Name string `json:"rfilename"`
	Size *int64 `json:"size"`
	// The checksums, listed with ?blobs=true: git's blob hash, and for an LFS file the content's sha256.
	BlobID string `json:"blobId"`
	LFS    *struct {
		SHA256 string `json:"sha256"`
	} `json:"lfs"`
}

type hubModel struct {
	SHA      string       `json:"sha"`
	Siblings []hubSibling `json:"siblings"`
}

// hubProgress is the "progress" message: the file in flight and the whole.
type hubProgress struct {
	File       string `json:"file"`
	FileDone   int64  `json:"file_done"`
	FileTotal  int64  `json:"file_total"`
	Done       int64  `json:"done"`
	Total      int64  `json:"total"`
	FilesDone  int    `json:"files_done"`
	FilesTotal int    `json:"files_total"`
}

type ndjsonOut struct {
	w http.ResponseWriter
	f http.Flusher
}

func (o ndjsonOut) send(v any) {
	b, _ := json.Marshal(v)
	_, _ = o.w.Write(append(b, '\n'))
	if o.f != nil {
		o.f.Flush()
	}
}

func (o ndjsonOut) line(format string, a ...any) {
	o.send(map[string]string{"line": fmt.Sprintf(format, a...)})
}

func hubEndpoint(environment []string) (string, error) {
	endpoint := hubDefaultEndpoint
	for _, kv := range environment {
		if v, ok := strings.CutPrefix(kv, "HF_ENDPOINT="); ok && strings.TrimSpace(v) != "" {
			endpoint = strings.TrimSpace(v)
		}
	}
	u, err := url.Parse(endpoint)
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Host == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" {
		return "", errors.New("HF_ENDPOINT is not a http(s) address")
	}
	return strings.TrimRight(u.String(), "/"), nil
}

func humanBytes(n int64) string {
	const unit = 1024
	if n < unit {
		return fmt.Sprintf("%d B", n)
	}
	div, exp := int64(unit), 0
	for m := n / unit; m >= unit; m /= unit {
		div *= unit
		exp++
	}
	return fmt.Sprintf("%.1f %ciB", float64(n)/float64(div), "KMGTPE"[exp])
}

// newModelDownload builds the handler. client may be nil (a default one).
func newModelDownload(root string, environment func(root string) []string, client *http.Client) http.Handler {
	if client == nil {
		tr := http.DefaultTransport.(*http.Transport).Clone()
		tr.ResponseHeaderTimeout = 60 * time.Second
		client = &http.Client{Transport: tr}
	}
	var busy sync.Mutex
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet { // /api/go-data/default-models
			listDefaultModels(w, root, environment(root), share.IsVisitor(r.Context()))
			return
		}
		if !requireJSON(w, r) {
			return
		}
		raw, ok := readBody(w, r)
		if !ok {
			return
		}
		if strings.HasSuffix(r.URL.Path, "/default-models/download") {
			env := environment(root)
			engine, models, status, err := chooseDefaultModels(root, raw)
			if err != nil {
				writeAPIError(w, status, err.Error())
				return
			}
			endpoint, err := hubEndpoint(env)
			if err != nil {
				writeAPIError(w, http.StatusInternalServerError, err.Error())
				return
			}
			if !busy.TryLock() {
				writeAPIError(w, http.StatusConflict, "a download is already running")
				return
			}
			defer busy.Unlock()
			out := startStream(w)
			out.line("Default models of %s", engine.Name)
			err = downloadDefaults(r.Context(), client, endpoint, root, env, models, out)
			finishStream(r, out, err, nil)
			return
		}
		var in struct {
			ModelType string `json:"model_type"`
			Repo      string `json:"repo"`
			Token     string `json:"token"`
		}
		dec := json.NewDecoder(bytes.NewReader(raw))
		dec.DisallowUnknownFields()
		if err := dec.Decode(&in); err != nil || dec.More() {
			writeAPIError(w, http.StatusBadRequest, `body must be {"model_type": "...", "repo": "owner/name", "token": "..."}`)
			return
		}
		in.ModelType, in.Repo = strings.TrimSpace(in.ModelType), strings.TrimSpace(in.Repo)
		in.Token = strings.TrimSpace(in.Token)
		if !hubRepoPattern.MatchString(in.Repo) || strings.Contains(in.Repo, "..") {
			writeAPIError(w, http.StatusBadRequest, `repo must look like "owner/name" (letters, digits, "." "_" "-")`)
			return
		}
		if in.ModelType != "" && (!hubTypePattern.MatchString(in.ModelType) || strings.Contains(in.ModelType, "..")) {
			writeAPIError(w, http.StatusBadRequest, "model_type must be one folder name (letters, digits, \".\" \"_\" \"-\"), or empty")
			return
		}
		if len(in.Token) > 256 || hubTokenBad.MatchString(in.Token) {
			writeAPIError(w, http.StatusBadRequest, "the token must be one word of at most 256 characters")
			return
		}
		endpoint, err := hubEndpoint(environment(root))
		if err != nil {
			writeAPIError(w, http.StatusInternalServerError, err.Error())
			return
		}
		if !busy.TryLock() {
			writeAPIError(w, http.StatusConflict, "a download is already running")
			return
		}
		defer busy.Unlock()

		dest := filepath.Join(root, "data", "models")
		if in.ModelType != "" {
			dest = filepath.Join(dest, in.ModelType)
		}
		dest = filepath.Join(dest, modelFolderName(in.Repo))

		out := startStream(w)
		rel, _ := filepath.Rel(root, dest)
		err = downloadRepo(r.Context(), client, endpoint, in.Repo, in.Token, dest, out)
		finishStream(r, out, err, map[string]any{"path": filepath.ToSlash(rel)})
	})
}

func startStream(w http.ResponseWriter) ndjsonOut {
	w.Header().Set("Content-Type", "application/x-ndjson")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(http.StatusOK)
	out := ndjsonOut{w: w}
	out.f, _ = w.(http.Flusher)
	return out
}

// finishStream sends the last message: {"done": true, "ok": ...}, with extra when it worked.
func finishStream(r *http.Request, out ndjsonOut, err error, extra map[string]any) {
	if r.Context().Err() != nil {
		return // the page went away; nothing to tell it
	}
	if err != nil {
		out.line("Error: %s", err)
		out.send(map[string]any{"done": true, "ok": false})
		return
	}
	last := map[string]any{"done": true, "ok": true}
	for k, v := range extra {
		last[k] = v
	}
	out.send(last)
}

func hubGet(ctx context.Context, client *http.Client, target, token string) (*http.Response, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, target, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "tts-webui")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	return client.Do(req)
}

func hubStatusError(resp *http.Response, repo string) error {
	switch resp.StatusCode {
	case http.StatusUnauthorized, http.StatusForbidden:
		return fmt.Errorf("the Hub refused access to %s (%d): it is private or gated. For a gated model, sign in at https://huggingface.co/%s, accept its terms on that page, then paste a read token of that account into the token field", repo, resp.StatusCode, repo)
	case http.StatusNotFound:
		return fmt.Errorf("%s was not found on the Hub: check the name (a private repository also answers this without a token)", repo)
	case http.StatusTooManyRequests:
		return errors.New("the Hub is limiting requests from this address: try again in a few minutes")
	}
	return fmt.Errorf("the Hub answered %d %s", resp.StatusCode, http.StatusText(resp.StatusCode))
}

// hubListing asks the Hub for the files of a repository at its main revision.
func hubListing(ctx context.Context, client *http.Client, endpoint, repo, token string) (hubModel, error) {
	var model hubModel
	resp, err := hubGet(ctx, client, endpoint+"/api/models/"+repo+"?blobs=true", token)
	if err != nil {
		return model, fmt.Errorf("could not reach the Hub: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return model, hubStatusError(resp, repo)
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, maxHubListing)).Decode(&model); err != nil {
		return model, fmt.Errorf("the Hub's file list could not be read: %w", err)
	}
	return model, nil
}

func downloadRepo(ctx context.Context, client *http.Client, endpoint, repo, token, dest string, out ndjsonOut) error {
	out.line("Looking up %s", repo)
	model, err := hubListing(ctx, client, endpoint, repo, token)
	if err != nil {
		return err
	}
	if model.SHA == "" || strings.ContainsAny(model.SHA, "/\\?#") {
		return errors.New("the Hub did not name a revision for this repository")
	}
	if len(model.Siblings) == 0 {
		return errors.New("the repository has no files")
	}
	if len(model.Siblings) > maxHubFiles {
		return fmt.Errorf("the repository lists %d files, more than the %d this downloader takes", len(model.Siblings), maxHubFiles)
	}

	type item struct {
		name string
		size int64 // -1 when the Hub did not say
	}
	var items []item
	var total int64
	for _, s := range model.Siblings {
		name, ok := hubFileName(s.Name)
		if !ok {
			return fmt.Errorf("the Hub listed a file name that is not safe to write: %q", s.Name)
		}
		size := int64(-1)
		if s.Size != nil && *s.Size >= 0 {
			size = *s.Size
			total += size
		}
		items = append(items, item{name, size})
	}
	if err := os.MkdirAll(dest, 0o755); err != nil {
		return fmt.Errorf("could not create %s: %w", dest, err)
	}
	out.line("%d files, %s, into %s", len(items), humanBytes(total), dest)

	var doneBytes int64
	for i, it := range items {
		target := filepath.Join(dest, filepath.FromSlash(it.name))
		if relPath, err := filepath.Rel(dest, target); err != nil || relPath == ".." || strings.HasPrefix(relPath, ".."+string(filepath.Separator)) || filepath.IsAbs(relPath) {
			return fmt.Errorf("refusing to write outside the model folder: %q", it.name)
		}
		if st, err := os.Stat(target); err == nil && st.Mode().IsRegular() && it.size >= 0 && st.Size() == it.size {
			out.line("[%d/%d] %s: already there", i+1, len(items), it.name)
			doneBytes += it.size
			out.send(map[string]any{"progress": hubProgress{File: it.name, FileDone: it.size, FileTotal: it.size, Done: doneBytes, Total: total, FilesDone: i + 1, FilesTotal: len(items)}})
			continue
		}
		if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
			return fmt.Errorf("could not create the folder for %s: %w", it.name, err)
		}
		out.line("[%d/%d] %s (%s)", i+1, len(items), it.name, sizeText(it.size))
		segs := strings.Split(it.name, "/")
		for j := range segs {
			segs[j] = url.PathEscape(segs[j])
		}
		fileURL := endpoint + "/" + repo + "/resolve/" + url.PathEscape(model.SHA) + "/" + strings.Join(segs, "/")
		n, err := fetchFile(ctx, client, repo, fileURL, token, target, it.size, func(fileDone int64) {
			out.send(map[string]any{"progress": hubProgress{File: it.name, FileDone: fileDone, FileTotal: it.size, Done: doneBytes + fileDone, Total: total, FilesDone: i, FilesTotal: len(items)}})
		})
		if err != nil {
			// A failed download must not leave an empty model folder behind: pages list the folders as models.
			// Remove refuses a folder that holds anything.
			_ = os.Remove(filepath.Dir(target))
			_ = os.Remove(dest)
			return fmt.Errorf("%s: %w", it.name, err)
		}
		if it.size < 0 {
			total += n
		}
		doneBytes += n
		out.send(map[string]any{"progress": hubProgress{File: it.name, FileDone: n, FileTotal: n, Done: doneBytes, Total: total, FilesDone: i + 1, FilesTotal: len(items)}})
	}
	out.line("Done: %s", dest)
	return nil
}

func sizeText(n int64) string {
	if n < 0 {
		return "size unknown"
	}
	return humanBytes(n)
}

// fetchFile downloads fileURL to dest through dest+".part", and removes the
// partial file when it fails or the request is cancelled. want is the size the
// Hub gave, or -1.
func fetchFile(ctx context.Context, client *http.Client, repo, fileURL, token, dest string, want int64, progress func(done int64)) (int64, error) {
	part := dest + ".part"
	n, err := fetchPart(ctx, client, repo, fileURL, token, part, want, nil, progress)
	if err != nil {
		return n, err
	}
	if err := os.Rename(part, dest); err != nil {
		os.Remove(part)
		return n, err
	}
	return n, nil
}

// fetchPart downloads fileURL into part, feeding the bytes to sum when it is
// not nil. When it fails, part is removed.
func fetchPart(ctx context.Context, client *http.Client, repo, fileURL, token, part string, want int64, sum io.Writer, progress func(done int64)) (int64, error) {
	resp, err := hubGet(ctx, client, fileURL, token)
	if err != nil {
		return 0, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return 0, hubStatusError(resp, repo)
	}
	f, err := os.Create(part)
	if err != nil {
		return 0, err
	}
	ok := false
	defer func() {
		f.Close()
		if !ok {
			os.Remove(part)
		}
	}()
	var dst io.Writer = f
	if sum != nil {
		dst = io.MultiWriter(f, sum)
	}
	var n int64
	last := time.Now()
	buf := make([]byte, 256<<10)
	for {
		m, rerr := resp.Body.Read(buf)
		if m > 0 {
			if _, werr := dst.Write(buf[:m]); werr != nil {
				return n, werr
			}
			n += int64(m)
			if time.Since(last) > 250*time.Millisecond {
				last = time.Now()
				progress(n)
			}
		}
		if rerr == io.EOF {
			break
		}
		if rerr != nil {
			return n, rerr
		}
	}
	if want >= 0 && n != want {
		return n, fmt.Errorf("got %d bytes, the Hub says the file has %d", n, want)
	}
	if err := f.Close(); err != nil {
		return n, err
	}
	ok = true
	return n, nil
}
