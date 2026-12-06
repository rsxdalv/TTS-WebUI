package extcatalog

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

const fetchedBase = `{"tabsInGroups":{"tools":[{"package_name":"fetched.one","name":"Fetched One"}]},"decorators":[]}`

// catalogServer serves the three files; files maps a name to its body (a missing name is a 404).
func catalogServer(t *testing.T, files map[string]string) (*httptest.Server, *atomic.Int32) {
	t.Helper()
	var hits atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits.Add(1)
		body, ok := files[strings.TrimPrefix(r.URL.Path, "/lib/")]
		if !ok {
			http.NotFound(w, r)
			return
		}
		_, _ = w.Write([]byte(body))
	}))
	t.Cleanup(srv.Close)
	return srv, &hits
}

func fetchStore(t *testing.T, url string) (*Store, string) {
	t.Helper()
	noEmbeddedByDefault = false
	t.Cleanup(func() { noEmbeddedByDefault = true })
	root := t.TempDir()
	return New(Options{Root: root, Token: "tok", CatalogURL: url + "/lib/"}), root
}

func okFiles() map[string]string {
	return map[string]string{
		"extensions.json":          fetchedBase,
		"extensions.external.json": `{"tabsInGroups":{}}`,
		"extensions.broken.json":   `{"tabsInGroups":{"broken":[]}}`,
	}
}

func TestRefreshKeepsTheFilesAndTheCatalogUsesThem(t *testing.T) {
	srv, _ := catalogServer(t, okFiles())
	s, root := fetchStore(t, srv.URL)
	res, err := s.Refresh(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if !res.Changed || res.Source != SourceFetched || res.FetchedAt == "" {
		t.Errorf("result %+v", res)
	}
	if _, err := os.Stat(filepath.Join(root, fetchedDir, "extensions.json")); err != nil {
		t.Error(err)
	}
	doc := s.Catalog(t.Context())
	if doc.Source != SourceFetched || doc.FetchedAt != res.FetchedAt {
		t.Errorf("document: source %q fetched_at %q", doc.Source, doc.FetchedAt)
	}
	if got := pkgs(s.Interface()); !strings.Contains(got, "fetched.one") || strings.Contains(got, "tts_webui_extension.omnivoice") {
		t.Errorf("interface list: %s", got)
	}
	// the same files again change nothing
	res, err = s.Refresh(t.Context())
	if err != nil || res.Changed {
		t.Errorf("second fetch: %+v %v", res, err)
	}
}

func TestRefreshFetchedFilesWinOverTheCloneOnDisk(t *testing.T) {
	srv, _ := catalogServer(t, okFiles())
	s, root := fetchStore(t, srv.URL)
	writeFile(t, root, "data/extensions-catalog/lib/extensions.json", `{"tabsInGroups":{"tools":[`+entry("clone.one", "Clone One")+`]}}`)
	if _, err := s.Refresh(t.Context()); err != nil {
		t.Fatal(err)
	}
	if got := pkgs(s.Interface()); !strings.Contains(got, "fetched.one") || strings.Contains(got, "clone.one") {
		t.Errorf("interface list: %s", got)
	}
}

func TestRefreshFailureLeavesWhatWasThere(t *testing.T) {
	for name, tc := range map[string]struct {
		file, body string
		missing    bool
	}{
		"not json":      {file: "extensions.json", body: "<html>"},
		"no extensions": {file: "extensions.json", body: `{"tabsInGroups":{}}`},
		"not an object": {file: "extensions.broken.json", body: `[]`},
		"not found":     {file: "extensions.broken.json", missing: true},
	} {
		t.Run(name, func(t *testing.T) {
			files := okFiles()
			if tc.missing {
				delete(files, tc.file)
			} else {
				files[tc.file] = tc.body
			}
			srv, _ := catalogServer(t, files)
			s, root := fetchStore(t, srv.URL)
			if _, err := s.Refresh(t.Context()); err == nil {
				t.Fatal("no error")
			}
			if _, err := os.Stat(filepath.Join(root, fetchedDir)); !os.IsNotExist(err) {
				t.Errorf("something was written: %v", err)
			}
			if !strings.Contains(pkgs(s.Interface()), "tts_webui_extension.omnivoice") {
				t.Error("the embedded catalog is gone")
			}
		})
	}
}

func TestRefreshEndpoint(t *testing.T) {
	srv, _ := catalogServer(t, okFiles())
	s, _ := fetchStore(t, srv.URL)
	h := s.Handler()
	if c, _ := call(t, h, "POST", "/api/extcatalog/refresh", "", ""); c != 403 {
		t.Errorf("no token: %d", c)
	}
	if c, _ := call(t, h, "GET", "/api/extcatalog/refresh", "", "tok"); c != 405 {
		t.Errorf("wrong method: %d", c)
	}
	c, b := call(t, h, "POST", "/api/extcatalog/refresh", "", "tok")
	if c != 200 {
		t.Fatalf("%d %s", c, b)
	}
	var got RefreshResult
	if err := json.Unmarshal([]byte(b), &got); err != nil || got.Source != "fetched" || !got.Changed {
		t.Errorf("%s %v", b, err)
	}
	// a failing source is a 502 with the reason
	bad := httptest.NewServer(http.NotFoundHandler())
	defer bad.Close()
	s2, _ := fetchStore(t, bad.URL)
	if c, b := call(t, s2.Handler(), "POST", "/api/extcatalog/refresh", "", "tok"); c != 502 || !strings.Contains(b, "error") {
		t.Errorf("failing source: %d %s", c, b)
	}
}

func TestRefreshIfStaleSkipsAFreshFetch(t *testing.T) {
	srv, hits := catalogServer(t, okFiles())
	s, _ := fetchStore(t, srv.URL)
	s.RefreshIfStale(t.Context(), time.Hour)
	first := hits.Load()
	if first != 3 {
		t.Fatalf("first: %d requests", first)
	}
	s.RefreshIfStale(t.Context(), time.Hour)
	if hits.Load() != first {
		t.Error("fetched again inside the age")
	}
	s.RefreshIfStale(t.Context(), 0)
	if hits.Load() == first {
		t.Error("did not fetch once stale")
	}
}

// The files the real catalog serves are the embedded ones when they were downloaded: they must pass the checks, or
// a refresh from GitHub would always fail.
func TestEmbeddedFilesPassTheFetchChecks(t *testing.T) {
	for _, name := range catalogFiles {
		b, err := embeddedCatalog.ReadFile("catalogdata/" + name)
		if err != nil {
			t.Fatal(err)
		}
		if why := checkCatalogFile(name, b); why != "" {
			t.Errorf("%s %s", name, why)
		}
	}
}
