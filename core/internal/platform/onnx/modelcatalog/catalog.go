package modelcatalog

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

// Source is a GitHub release whose assets are model archives.
type Source struct {
	Owner, Repo, Tag string
	BaseURL          string // "" = https://api.github.com (tests point it elsewhere)
	Token            string // optional; lifts the 60 requests/hour anonymous limit
	HTTP             *http.Client
}

// DefaultSource is the sherpa-onnx `tts-models` release.
func DefaultSource() Source {
	return Source{Owner: "k2-fsa", Repo: "sherpa-onnx", Tag: "tts-models"}
}

func (s Source) String() string { return s.Owner + "/" + s.Repo + "@" + s.Tag }

// Asset is the part of a GitHub release asset the catalog keeps.
type Asset struct {
	Name      string    `json:"name"`
	Size      int64     `json:"size"`
	Digest    string    `json:"digest"` // "sha256:<hex>", empty on older assets
	URL       string    `json:"browser_download_url"`
	Updated   time.Time `json:"updated_at"`
	Downloads int       `json:"download_count"`
}

type release struct {
	Assets []Asset `json:"assets"`
}

// fetch reads the release. One call returns every asset (the release lists all of
// them), so a refresh costs one API request, and a 304 for an unchanged release
// does not count against the rate limit.
func (s Source) fetch(ctx context.Context, etag string) (assets []Asset, newETag string, notModified bool, err error) {
	base := s.BaseURL
	if base == "" {
		base = "https://api.github.com"
	}
	url := fmt.Sprintf("%s/repos/%s/%s/releases/tags/%s", base, s.Owner, s.Repo, s.Tag)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, "", false, err
	}
	req.Header.Set("Accept", "application/vnd.github+json")
	req.Header.Set("User-Agent", "tts-webui-onnx-catalog")
	if s.Token != "" {
		req.Header.Set("Authorization", "Bearer "+s.Token)
	}
	if etag != "" {
		req.Header.Set("If-None-Match", etag)
	}
	hc := s.HTTP
	if hc == nil {
		hc = &http.Client{Timeout: 30 * time.Second}
	}
	resp, err := hc.Do(req)
	if err != nil {
		return nil, "", false, err
	}
	defer resp.Body.Close()
	switch {
	case resp.StatusCode == http.StatusNotModified:
		return nil, etag, true, nil
	case resp.StatusCode == http.StatusForbidden || resp.StatusCode == http.StatusTooManyRequests:
		if resp.Header.Get("X-RateLimit-Remaining") == "0" {
			reset := resp.Header.Get("X-RateLimit-Reset")
			if sec, perr := parseUnix(reset); perr == nil {
				reset = sec.Format(time.RFC3339)
			}
			return nil, "", false, fmt.Errorf("GitHub rate limit reached (resets %s); set GITHUB_TOKEN to raise it", reset)
		}
		fallthrough
	case resp.StatusCode != http.StatusOK:
		b, _ := io.ReadAll(io.LimitReader(resp.Body, 300))
		return nil, "", false, fmt.Errorf("GitHub %s: %s %s", url, resp.Status, strings.TrimSpace(string(b)))
	}
	var rel release
	if err := json.NewDecoder(resp.Body).Decode(&rel); err != nil {
		return nil, "", false, fmt.Errorf("reading the release: %w", err)
	}
	return rel.Assets, resp.Header.Get("ETag"), false, nil
}

func parseUnix(s string) (time.Time, error) {
	var n int64
	if _, err := fmt.Sscan(s, &n); err != nil {
		return time.Time{}, err
	}
	return time.Unix(n, 0).UTC(), nil
}

// Snapshot is one state of the catalog.
type Snapshot struct {
	Source    string    `json:"source"`
	FetchedAt time.Time `json:"fetched_at"`
	ETag      string    `json:"etag"`
	// Stale is true when the last refresh failed and this is the older copy.
	Stale     bool    `json:"stale"`
	LastError string  `json:"last_error,omitempty"`
	Entries   []Entry `json:"-"`

	assets []Asset
}

// Catalog keeps the release's model list fresh: in memory, and on disk so a
// restart (or no network) still has a list.
type Catalog struct {
	src       Source
	ttl       time.Duration
	cacheFile string
	now       func() time.Time

	mu   sync.Mutex
	snap *Snapshot
}

// New makes a catalog. cacheFile may be "" (memory only). ttl is how long a
// fetched list is trusted before the next request asks GitHub again.
func New(src Source, ttl time.Duration, cacheFile string) *Catalog {
	c := &Catalog{src: src, ttl: ttl, cacheFile: cacheFile, now: time.Now}
	c.loadDisk()
	return c
}

type diskFile struct {
	Source    string    `json:"source"`
	ETag      string    `json:"etag"`
	FetchedAt time.Time `json:"fetched_at"`
	Assets    []Asset   `json:"assets"`
}

// the assets are stored raw, not the parsed entries, so a better ParseName
// applies to an old cache too.
func (c *Catalog) loadDisk() {
	if c.cacheFile == "" {
		return
	}
	b, err := os.ReadFile(c.cacheFile)
	if err != nil {
		return
	}
	var d diskFile
	if json.Unmarshal(b, &d) != nil || d.Source != c.src.String() {
		return
	}
	c.snap = buildSnapshot(c.src, d.Assets, d.ETag, d.FetchedAt)
}

func (c *Catalog) saveDisk() {
	if c.cacheFile == "" || c.snap == nil {
		return
	}
	b, err := json.Marshal(diskFile{Source: c.snap.Source, ETag: c.snap.ETag, FetchedAt: c.snap.FetchedAt, Assets: c.snap.assets})
	if err != nil {
		return
	}
	if os.MkdirAll(filepath.Dir(c.cacheFile), 0o755) != nil {
		return
	}
	tmp := c.cacheFile + ".tmp"
	if os.WriteFile(tmp, b, 0o644) == nil {
		_ = os.Rename(tmp, c.cacheFile)
	}
}

func buildSnapshot(src Source, assets []Asset, etag string, at time.Time) *Snapshot {
	s := &Snapshot{Source: src.String(), FetchedAt: at, ETag: etag, assets: assets}
	for _, a := range assets {
		if !IsModelAsset(a.Name) {
			continue
		}
		e := ParseName(a.Name)
		e.Size = a.Size
		e.SizeMB = float64(a.Size) / (1 << 20)
		e.SHA256 = strings.TrimPrefix(a.Digest, "sha256:")
		e.URL = a.URL
		e.Updated = a.Updated
		e.Downloads = a.Downloads
		s.Entries = append(s.Entries, e)
	}
	sort.Slice(s.Entries, func(i, j int) bool { return s.Entries[i].Name < s.Entries[j].Name })
	return s
}

// Get returns the catalog, asking GitHub when the copy is older than the ttl or
// force is set. When GitHub fails it returns the older copy marked Stale; only a
// catalog that never loaded returns the error.
func (c *Catalog) Get(ctx context.Context, force bool) (Snapshot, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.snap != nil && !force && c.now().Sub(c.snap.FetchedAt) < c.ttl {
		return *c.snap, nil
	}
	etag := ""
	if c.snap != nil {
		etag = c.snap.ETag
	}
	assets, newETag, notModified, err := c.src.fetch(ctx, etag)
	switch {
	case err != nil:
		if c.snap == nil {
			return Snapshot{}, err
		}
		c.snap.Stale, c.snap.LastError = true, err.Error()
	case notModified:
		c.snap.FetchedAt, c.snap.Stale, c.snap.LastError = c.now(), false, ""
		c.saveDisk()
	default:
		c.snap = buildSnapshot(c.src, assets, newETag, c.now())
		c.saveDisk()
	}
	return *c.snap, nil
}

var errNoSuch = errors.New("no such model")

// Find is one entry by asset name (with or without .tar.bz2).
func (s Snapshot) Find(name string) (Entry, error) {
	name = strings.TrimSuffix(name, ".tar.bz2") + ".tar.bz2"
	for _, e := range s.Entries {
		if e.Name == name {
			return e, nil
		}
	}
	return Entry{}, errNoSuch
}
