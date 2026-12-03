package extcatalog

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

// The catalog's files, fetched from the web catalog's repository (github.com/rsxdalv/tts-webui-extension-catalog,
// lib/) on request and at start. A fetched copy is kept in data/extensions-catalog-fetched/ (never in the clone,
// which is a git checkout) and wins over the clone and over the embedded copy, file by file. A file is replaced only
// by one that was fetched whole and passed the checks below, so a failed fetch leaves what was there.
// See documentation/core-rewrite/NATIVE-CATALOG.md.

// DefaultCatalogURL is the directory the files are fetched from (Options.CatalogURL overrides it, for tests).
const DefaultCatalogURL = "https://raw.githubusercontent.com/rsxdalv/tts-webui-extension-catalog/main/lib/"

// SourceFetched is CatalogDoc.Source when all three files are fetched ones.
const SourceFetched = "fetched"

const (
	fetchedMeta    = "fetched.json"
	maxCatalogFile = 4 << 20
	fetchTimeout   = 20 * time.Second
)

var (
	fetchedDir   = filepath.Join("data", "extensions-catalog-fetched")
	catalogFiles = []string{"extensions.json", "extensions.external.json", "extensions.broken.json"}
)

// fetchedInfo is fetched.json: when the files were fetched and from where.
type fetchedInfo struct {
	At  time.Time `json:"at"`
	URL string    `json:"url"`
}

// RefreshResult is the answer of POST /api/extcatalog/refresh.
type RefreshResult struct {
	// Changed is false when the files fetched are the ones already in use.
	Changed bool `json:"changed"`
	// FetchedAt is the time of this fetch (RFC 3339).
	FetchedAt string `json:"fetched_at"`
	// Source is what the catalog is made of now: fetched, disk, embedded or mixed.
	Source string `json:"source"`
}

func (s *Store) catalogURL() string {
	u := s.opts.CatalogURL
	if u == "" {
		u = DefaultCatalogURL
	}
	if !strings.HasSuffix(u, "/") {
		u += "/"
	}
	return u
}

func (s *Store) readFetchedInfo() (fetchedInfo, bool) {
	var fi fetchedInfo
	b, err := os.ReadFile(filepath.Join(s.opts.Root, fetchedDir, fetchedMeta))
	if err != nil || json.Unmarshal(b, &fi) != nil || fi.At.IsZero() {
		return fetchedInfo{}, false
	}
	return fi, true
}

// checkCatalogFile says why a fetched file must not be used ("" when it can be): it is a JSON object, and the base
// file lists at least one entry that names a package.
func checkCatalogFile(name string, b []byte) string {
	v, err := Parse(b)
	o, ok := v.(*Obj)
	if err != nil || !ok {
		return "is not a JSON object"
	}
	if name != "extensions.json" {
		return ""
	}
	g, _ := o.Vals["tabsInGroups"].(*Obj)
	n := 0
	if g != nil {
		for _, k := range g.Keys {
			for _, e := range entries(g.Vals[k]) {
				if e.Str("package_name") != "" {
					n++
				}
			}
		}
	}
	if n == 0 {
		return "lists no extension"
	}
	return ""
}

// current is the bytes of a catalog file now in use (the fetched one, else the clone's, else the embedded copy).
func (s *Store) current(name string) []byte {
	for _, p := range []string{filepath.Join(fetchedDir, name), filepath.Join(catalogDir, name)} {
		if b, err := os.ReadFile(filepath.Join(s.opts.Root, p)); err == nil {
			return b
		}
	}
	b, _ := embeddedCatalog.ReadFile("catalogdata/" + name)
	return b
}

// Refresh fetches the catalog's files and keeps them. The source is Options.CatalogURL (else DefaultCatalogURL), never
// something a request says. Nothing is written unless all three arrive and pass the checks. One fetch runs at a time
// (errBusy otherwise).
func (s *Store) Refresh(ctx context.Context) (RefreshResult, error) {
	if !s.fetch.TryLock() {
		return RefreshResult{}, fmt.Errorf("%w: the catalog is being fetched", errBusy)
	}
	defer s.fetch.Unlock()

	client := s.opts.HTTPClient
	if client == nil {
		client = &http.Client{Timeout: fetchTimeout}
	}
	base := s.catalogURL()
	got := map[string][]byte{}
	for _, name := range catalogFiles {
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, base+name, nil)
		if err != nil {
			return RefreshResult{}, err
		}
		resp, err := client.Do(req)
		if err != nil {
			return RefreshResult{}, fmt.Errorf("cannot fetch %s: %w", name, err)
		}
		b, err := io.ReadAll(io.LimitReader(resp.Body, maxCatalogFile+1))
		resp.Body.Close()
		switch {
		case err != nil:
			return RefreshResult{}, fmt.Errorf("cannot read %s: %w", name, err)
		case resp.StatusCode != http.StatusOK:
			return RefreshResult{}, fmt.Errorf("cannot fetch %s: %s", name, resp.Status)
		case len(b) > maxCatalogFile:
			return RefreshResult{}, fmt.Errorf("%s is larger than %d bytes", name, maxCatalogFile)
		}
		if why := checkCatalogFile(name, b); why != "" {
			return RefreshResult{}, fmt.Errorf("%s %s", name, why)
		}
		got[name] = b
	}

	changed := false
	for _, name := range catalogFiles {
		if !bytes.Equal(bytes.TrimSpace(got[name]), bytes.TrimSpace(s.current(name))) {
			changed = true
		}
	}
	dir := filepath.Join(s.opts.Root, fetchedDir)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return RefreshResult{}, err
	}
	for _, name := range catalogFiles {
		if err := writeAtomic(filepath.Join(dir, name), got[name]); err != nil {
			return RefreshResult{}, err
		}
	}
	now := time.Now().UTC().Truncate(time.Second)
	meta, _ := json.Marshal(fetchedInfo{At: now, URL: base})
	if err := writeAtomic(filepath.Join(dir, fetchedMeta), meta); err != nil {
		return RefreshResult{}, err
	}
	s.opts.Logf("extcatalog: catalog fetched from %s (changed: %v)", base, changed)
	doc := s.Catalog(ctx)
	return RefreshResult{Changed: changed, FetchedAt: now.Format(time.RFC3339), Source: doc.Source}, nil
}

// RefreshIfStale fetches when nothing was fetched in the last maxAge. It is what the app runs at start (with 24 h); a
// failure is logged, not returned (the catalog in use stays).
func (s *Store) RefreshIfStale(ctx context.Context, maxAge time.Duration) {
	if fi, ok := s.readFetchedInfo(); ok && time.Since(fi.At) < maxAge {
		return
	}
	if _, err := s.Refresh(ctx); err != nil {
		s.opts.Logf("extcatalog: catalog not fetched: %v", err)
	}
}
