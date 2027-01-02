package react_ui_backend

// The finished size of a file the Hugging Face cache is downloading, so that the
// download notice can show a percentage. The partial file is named by the blob's
// hash, and the Hub's listing of the repository gives each file's hash and size.
//
//   - The poll never waits: it gets what is known, and an unknown file starts one
//     lookup in the background.
//   - The Hub is huggingface.co or HF_ENDPOINT, as for the Model Downloader, and
//     nothing is asked when HF_HUB_OFFLINE (or TRANSFORMERS_OFFLINE) is set.
//   - No token is sent. A private or gated repository therefore has no total, and
//     the notice keeps to the bytes so far; so does any error.
//   - Only the listing of "main" is read. A download of another revision whose
//     file differs from main's has no total either.
//
// The only thing that leaves the machine is the name of a repository that is
// being downloaded from that Hub at that moment.

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"sync"
	"time"
)

const (
	hubSizesTimeout = 10 * time.Second
	hubSizesRetry   = time.Minute // after a failed lookup, or a file the listing did not have
	maxHubSizeRepos = 256
)

type hubSizes struct {
	client *http.Client
	now    func() time.Time

	mu    sync.Mutex
	repos map[string]*hubRepoSizes // by the listing's address
}

type hubRepoSizes struct {
	sizes    map[string]int64 // by blob hash; a hash's size never changes, so these are kept
	asked    time.Time        // when the last lookup ended
	fetching bool
}

func newHubSizes(client *http.Client) *hubSizes {
	if client == nil {
		client = &http.Client{}
	}
	return &hubSizes{client: client, now: time.Now, repos: map[string]*hubRepoSizes{}}
}

// hubListingURL is the listing of a repository named as the cache names it
// ("org/name", "datasets/org/name"), or "" for a name that is not one.
func hubListingURL(endpoint, repo string) string {
	kind := "models"
	for _, k := range []string{"datasets", "spaces"} {
		if rest, ok := strings.CutPrefix(repo, k+"/"); ok {
			kind, repo = k, rest
		}
	}
	if !hubRepoPattern.MatchString(repo) || strings.Contains(repo, "..") {
		return ""
	}
	return endpoint + "/api/" + kind + "/" + repo + "/revision/main?blobs=true"
}

// lookup returns the size of the blob etag of repo if it is known by now. When
// it is not, it starts finding out, at most one request per repository at a time.
func (h *hubSizes) lookup(endpoint, repo, etag string) (int64, bool) {
	target := hubListingURL(endpoint, repo)
	if target == "" || etag == "" {
		return 0, false
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	r := h.repos[target]
	if r == nil {
		if len(h.repos) >= maxHubSizeRepos {
			clear(h.repos)
		}
		r = &hubRepoSizes{sizes: map[string]int64{}}
		h.repos[target] = r
	}
	if n, ok := r.sizes[etag]; ok {
		return n, true
	}
	if !r.fetching && h.now().Sub(r.asked) >= hubSizesRetry {
		r.fetching = true
		go h.fetch(target, r)
	}
	return 0, false
}

func (h *hubSizes) fetch(target string, r *hubRepoSizes) {
	sizes := h.read(target)
	h.mu.Lock()
	defer h.mu.Unlock()
	for k, v := range sizes {
		r.sizes[k] = v
	}
	r.asked, r.fetching = h.now(), false
}

// read returns size by blob hash, or nil on any failure.
func (h *hubSizes) read(target string) map[string]int64 {
	ctx, cancel := context.WithTimeout(context.Background(), hubSizesTimeout)
	defer cancel()
	resp, err := hubGet(ctx, h.client, target, "")
	if err != nil {
		return nil
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil
	}
	var listing struct {
		Private bool            `json:"private"`
		Gated   json.RawMessage `json:"gated"` // false, "auto" or "manual"
		Files   []struct {
			Size   int64  `json:"size"`
			BlobID string `json:"blobId"`
			LFS    *struct {
				SHA256 string `json:"sha256"`
				Size   int64  `json:"size"`
			} `json:"lfs"`
		} `json:"siblings"`
	}
	if json.NewDecoder(io.LimitReader(resp.Body, maxHubListing)).Decode(&listing) != nil {
		return nil
	}
	if gated := string(listing.Gated); listing.Private || (gated != "" && gated != "false") {
		return nil
	}
	sizes := map[string]int64{}
	for _, f := range listing.Files {
		switch {
		case f.LFS != nil && f.LFS.SHA256 != "" && f.LFS.Size > 0:
			sizes[f.LFS.SHA256] = f.LFS.Size
		case f.LFS == nil && f.BlobID != "" && f.Size > 0:
			sizes[f.BlobID] = f.Size
		}
	}
	return sizes
}

// hubOffline reads the variables as huggingface_hub does.
func hubOffline(environment []string) bool {
	vars := map[string]string{}
	for _, kv := range environment {
		if k, v, ok := strings.Cut(kv, "="); ok {
			vars[k] = v
		}
	}
	value := vars["HF_HUB_OFFLINE"]
	if value == "" {
		value = vars["TRANSFORMERS_OFFLINE"]
	}
	switch strings.ToUpper(value) {
	case "1", "ON", "YES", "TRUE":
		return true
	}
	return false
}
