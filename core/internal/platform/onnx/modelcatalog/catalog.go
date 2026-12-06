package modelcatalog

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

// Provider is one place models are listed: a GitHub release or Hugging Face.
type Provider interface {
	// Name says where the list comes from (shown with its freshness).
	Name() string
	// Get returns the list, asking the source when the copy is older than the ttl
	// or force is set. A failed refresh returns the older copy marked Stale; only
	// a provider that never loaded returns the error.
	Get(ctx context.Context, force bool) (Snapshot, error)
}

// Snapshot is one state of a provider's list.
type Snapshot struct {
	Source    string    `json:"source"`
	FetchedAt time.Time `json:"fetched_at"`
	ETag      string    `json:"etag,omitempty"`
	// Stale is true when the last refresh failed and this is the older copy.
	Stale     bool   `json:"stale"`
	LastError string `json:"last_error,omitempty"`
	// Warning is something true about the list that the reader should know,
	// e.g. that GitHub stopped listing assets at its cap.
	Warning string  `json:"warning,omitempty"`
	Entries []Entry `json:"-"`
}

// fetchFunc reads the source's raw items. etag is the one of the copy in
// memory ("" = none); notModified says that copy is still current.
type fetchFunc[T any] func(ctx context.Context, etag string) (items []T, newETag string, notModified bool, warning string, err error)

// Catalog keeps one source's list fresh: in memory, and on disk so a restart
// (or no network) still has a list. T is the source's raw item; the raw items,
// not the parsed entries, are what is stored, so a better parser applies to an
// old cache too.
type Catalog[T any] struct {
	name      string
	ttl       time.Duration
	cacheFile string
	now       func() time.Time
	fetch     fetchFunc[T]
	build     func([]T) []Entry

	mu   sync.Mutex
	snap *Snapshot
	raw  []T
}

func newCatalog[T any](name string, ttl time.Duration, cacheFile string, fetch fetchFunc[T], build func([]T) []Entry) *Catalog[T] {
	c := &Catalog[T]{name: name, ttl: ttl, cacheFile: cacheFile, now: time.Now, fetch: fetch, build: build}
	c.loadDisk()
	return c
}

func (c *Catalog[T]) Name() string { return c.name }

type diskFile[T any] struct {
	Source    string    `json:"source"`
	ETag      string    `json:"etag"`
	FetchedAt time.Time `json:"fetched_at"`
	Warning   string    `json:"warning,omitempty"`
	Items     []T       `json:"items"`
}

func (c *Catalog[T]) loadDisk() {
	if c.cacheFile == "" {
		return
	}
	b, err := os.ReadFile(c.cacheFile)
	if err != nil {
		return
	}
	var d diskFile[T]
	if json.Unmarshal(b, &d) != nil || d.Source != c.name {
		return
	}
	c.setSnap(d.Items, d.ETag, d.FetchedAt, d.Warning)
}

func (c *Catalog[T]) setSnap(items []T, etag string, at time.Time, warning string) {
	c.raw = items
	c.snap = &Snapshot{Source: c.name, FetchedAt: at, ETag: etag, Warning: warning, Entries: c.build(items)}
	sort.SliceStable(c.snap.Entries, func(i, j int) bool { return c.snap.Entries[i].Name < c.snap.Entries[j].Name })
}

func (c *Catalog[T]) saveDisk() {
	if c.cacheFile == "" || c.snap == nil {
		return
	}
	b, err := json.Marshal(diskFile[T]{Source: c.name, ETag: c.snap.ETag, FetchedAt: c.snap.FetchedAt, Warning: c.snap.Warning, Items: c.raw})
	if err != nil || os.MkdirAll(filepath.Dir(c.cacheFile), 0o755) != nil {
		return
	}
	tmp := c.cacheFile + ".tmp"
	if os.WriteFile(tmp, b, 0o644) == nil {
		_ = os.Rename(tmp, c.cacheFile)
	}
}

// Get implements Provider.
func (c *Catalog[T]) Get(ctx context.Context, force bool) (Snapshot, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.snap != nil && !force && c.now().Sub(c.snap.FetchedAt) < c.ttl {
		return *c.snap, nil
	}
	etag := ""
	if c.snap != nil {
		etag = c.snap.ETag
	}
	items, newETag, notModified, warning, err := c.fetch(ctx, etag)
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
		c.setSnap(items, newETag, c.now(), warning)
		c.saveDisk()
	}
	return *c.snap, nil
}

var errNoSuch = errors.New("no such model")

// FindEntry is one entry by name. A GitHub asset may be given without its
// .tar.bz2 extension.
func FindEntry(entries []Entry, name string) (Entry, error) {
	for _, e := range entries {
		if e.Name == name {
			return e, nil
		}
	}
	for _, e := range entries {
		if e.Name == name+".tar.bz2" {
			return e, nil
		}
	}
	return Entry{}, errNoSuch
}

// uniq drops later entries with a name already listed.
func uniq(entries []Entry) []Entry {
	seen := map[string]bool{}
	out := entries[:0:0]
	for _, e := range entries {
		if !seen[e.Name] {
			seen[e.Name] = true
			out = append(out, e)
		}
	}
	return out
}

func lower(s string) string { return strings.ToLower(s) }
