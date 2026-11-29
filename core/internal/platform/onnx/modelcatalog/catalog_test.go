package modelcatalog

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func TestParseName(t *testing.T) {
	cases := []struct {
		name                                                            string
		kind, family, lang, voice, quality, precision, variant, version string
	}{
		{"vits-piper-en_US-amy-low.tar.bz2", "vits", "piper", "en_US", "amy", "low", "", "", ""},
		{"vits-piper-en_US-hfc_male-medium-int8.tar.bz2", "vits", "piper", "en_US", "hfc_male", "medium", "int8", "", ""},
		{"vits-piper-fr_FR-tjiho-model1-int8.tar.bz2", "vits", "piper", "fr_FR", "tjiho-model1", "", "int8", "", ""},
		{"vits-piper-ne_NP-google-x_low-fp16.tar.bz2", "vits", "piper", "ne_NP", "google", "x_low", "fp16", "", ""},
		{"vits-mms-spa.tar.bz2", "vits", "mms", "spa", "", "", "", "", ""},
		{"vits-coqui-uk-mai.tar.bz2", "vits", "coqui", "uk", "mai", "", "", "", ""},
		{"vits-icefall-en_US-ljspeech-low.tar.bz2", "vits", "vits", "en_US", "ljspeech-low", "", "", "", ""},
		{"kitten-nano-en-v0_8-int8.tar.bz2", "kitten", "kitten", "en", "", "", "int8", "nano", "v0_8"},
		{"kitten-mini-en-v0_8.tar.bz2", "kitten", "kitten", "en", "", "", "", "mini", "v0_8"},
		{"kokoro-int8-multi-lang-v1_1.tar.bz2", "kokoro", "kokoro", "multi", "", "", "int8", "", "v1_1"},
		{"kokoro-en-v0_19.tar.bz2", "kokoro", "kokoro", "en", "", "", "", "", "v0_19"},
		{"matcha-icefall-en_US-ljspeech.tar.bz2", "matcha", "matcha", "en_US", "ljspeech", "", "", "", ""},
		{"matcha-tts-fa_en-musa.tar.bz2", "matcha", "matcha", "fa_en", "musa", "", "", "", ""},
		{"sherpa-onnx-supertonic-tts-int8-2026-03-06.tar.bz2", "supertonic", "supertonic", "", "", "", "int8", "", ""},
	}
	for _, c := range cases {
		e := ParseName(c.name)
		got := []string{e.Kind, e.Family, e.Language, e.Voice, e.Quality, e.Precision, e.Variant, e.Version}
		want := []string{c.kind, c.family, c.lang, c.voice, c.quality, c.precision, c.variant, c.version}
		if strings.Join(got, "|") != strings.Join(want, "|") {
			t.Errorf("%s:\n got %q\nwant %q", c.name, got, want)
		}
	}
}

func TestIsModelAsset(t *testing.T) {
	for name, want := range map[string]bool{
		"kitten-nano-en-v0_8-int8.tar.bz2": true, "espeak-ng-data.tar.bz2": false,
		"espeak-ng-data.zip": false, "trump.wav": false, "checksum.txt": false,
		"sherpa-onnx-non-streaming-tts-x64-v1.9.22.exe": false,
	} {
		if IsModelAsset(name) != want {
			t.Errorf("IsModelAsset(%q) != %v", name, want)
		}
	}
}

// release serves a fixed asset list and counts requests; it answers 304 to a
// matching ETag like GitHub does.
type release_ struct {
	hits, notModified atomic.Int32
	fail              atomic.Bool
}

func (r *release_) ServeHTTP(w http.ResponseWriter, req *http.Request) {
	r.hits.Add(1)
	if r.fail.Load() {
		http.Error(w, "boom", http.StatusInternalServerError)
		return
	}
	if req.Header.Get("If-None-Match") == `"v1"` {
		r.notModified.Add(1)
		w.WriteHeader(http.StatusNotModified)
		return
	}
	w.Header().Set("ETag", `"v1"`)
	_ = json.NewEncoder(w).Encode(map[string]any{"assets": []Asset{
		{Name: "kitten-nano-en-v0_8-int8.tar.bz2", Size: 31220690, Digest: "sha256:6fa5", URL: "https://x/kitten", Downloads: 10},
		{Name: "vits-piper-de_DE-thorsten-low.tar.bz2", Size: 60 << 20, Downloads: 5},
		{Name: "vits-piper-de_DE-thorsten-medium.tar.bz2", Size: 80 << 20, Downloads: 50},
		{Name: "vits-piper-en_US-amy-low.tar.bz2", Size: 50 << 20, Downloads: 1},
		{Name: "trump.wav", Size: 5},
		{Name: "espeak-ng-data.tar.bz2", Size: 9},
	}})
}

func newTestCatalog(t *testing.T, r *release_, ttl time.Duration, cache string) *Catalog {
	ts := httptest.NewServer(r)
	t.Cleanup(ts.Close)
	return New(Source{Owner: "o", Repo: "r", Tag: "t", BaseURL: ts.URL}, ttl, cache)
}

func TestCatalogCachesAndRevalidates(t *testing.T) {
	r := &release_{}
	c := newTestCatalog(t, r, time.Hour, "")
	ctx := context.Background()
	sn, err := c.Get(ctx, false)
	if err != nil || len(sn.Entries) != 4 {
		t.Fatalf("entries = %d, err = %v (want 4: wav and espeak data are not models)", len(sn.Entries), err)
	}
	if _, err := c.Get(ctx, false); err != nil || r.hits.Load() != 1 {
		t.Fatalf("a fresh copy must not ask GitHub again, hits = %d", r.hits.Load())
	}
	if sn, err = c.Get(ctx, true); err != nil || r.notModified.Load() != 1 || sn.Stale || len(sn.Entries) != 4 {
		t.Fatalf("forced refresh: notModified=%d stale=%v err=%v", r.notModified.Load(), sn.Stale, err)
	}
}

func TestCatalogStaleWhenGitHubFails(t *testing.T) {
	r := &release_{}
	c := newTestCatalog(t, r, time.Hour, "")
	if _, err := c.Get(context.Background(), false); err != nil {
		t.Fatal(err)
	}
	r.fail.Store(true)
	sn, err := c.Get(context.Background(), true)
	if err != nil || !sn.Stale || sn.LastError == "" || len(sn.Entries) != 4 {
		t.Fatalf("want the old list marked stale, got stale=%v err=%v n=%d", sn.Stale, err, len(sn.Entries))
	}
}

func TestCatalogFirstLoadErrorAndDiskCache(t *testing.T) {
	r := &release_{}
	r.fail.Store(true)
	cache := filepath.Join(t.TempDir(), "c.json")
	c := newTestCatalog(t, r, time.Hour, cache)
	if _, err := c.Get(context.Background(), false); err == nil {
		t.Fatal("a catalog that never loaded must return the error")
	}
	r.fail.Store(false)
	if _, err := c.Get(context.Background(), false); err != nil {
		t.Fatal(err)
	}
	// a new process with GitHub down still has the list from disk
	r.fail.Store(true)
	c2 := newTestCatalog(t, r, 0, cache)
	sn, err := c2.Get(context.Background(), false)
	if err != nil || !sn.Stale || len(sn.Entries) != 4 {
		t.Fatalf("disk cache: stale=%v err=%v n=%d", sn.Stale, err, len(sn.Entries))
	}
}

func TestSearch(t *testing.T) {
	c := newTestCatalog(t, &release_{}, time.Hour, "")
	sn, _ := c.Get(context.Background(), false)
	names := func(q Query) string {
		var n []string
		for _, e := range Search(sn.Entries, q).Items {
			n = append(n, strings.TrimSuffix(e.Name, ".tar.bz2"))
		}
		return strings.Join(n, ",")
	}
	for _, c := range []struct {
		q    Query
		want string
	}{
		{Query{Text: "german"}, "vits-piper-de_DE-thorsten-low,vits-piper-de_DE-thorsten-medium"},
		{Query{Language: "de", MaxMB: 70}, "vits-piper-de_DE-thorsten-low"},
		{Query{Language: "de_DE", Quality: "medium"}, "vits-piper-de_DE-thorsten-medium"},
		{Query{Family: "piper", Sort: "downloads", Limit: 2}, "vits-piper-de_DE-thorsten-medium,vits-piper-de_DE-thorsten-low"},
		{Query{Kind: "kitten", Precision: "int8"}, "kitten-nano-en-v0_8-int8"},
		{Query{Precision: "default", Family: "kitten"}, ""},
		{Query{Text: "thorsten amy"}, ""},
		{Query{Sort: "-size", Limit: 1}, "vits-piper-de_DE-thorsten-medium"},
	} {
		if got := names(c.q); got != c.want {
			t.Errorf("%+v:\n got %s\nwant %s", c.q, got, c.want)
		}
	}
	if r := Search(sn.Entries, Query{Limit: 1, Offset: 99}); len(r.Items) != 0 || r.Total != 4 {
		t.Errorf("offset past the end: %+v", r)
	}
}

func TestServer(t *testing.T) {
	c := newTestCatalog(t, &release_{}, time.Hour, "")
	srv := httptest.NewServer((&Server{Catalog: c, PinnedURLs: func() map[string]bool {
		return map[string]bool{"https://x/kitten": true}
	}}).Handler())
	defer srv.Close()

	get := func(path string) (int, string) {
		resp, err := http.Get(srv.URL + path)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		var b strings.Builder
		buf := make([]byte, 4096)
		for {
			n, err := resp.Body.Read(buf)
			b.Write(buf[:n])
			if err != nil {
				break
			}
		}
		return resp.StatusCode, b.String()
	}

	code, body := get("/models?pinned=true")
	if code != 200 || !strings.Contains(body, `"total": 1`) || !strings.Contains(body, "kitten-nano") {
		t.Errorf("pinned filter: %d %s", code, body)
	}
	if code, body = get("/models?q=piper&limit=1"); code != 200 || !strings.Contains(body, `"total": 3`) {
		t.Errorf("search: %d %s", code, body)
	}
	if code, _ = get("/models?max_mb=abc"); code != 400 {
		t.Errorf("bad max_mb: %d", code)
	}
	if code, _ = get("/models/nope"); code != 404 {
		t.Errorf("unknown model: %d", code)
	}
	if code, body = get("/models/vits-piper-en_US-amy-low/pin"); code != 200 || !strings.Contains(body, `Kind:    "vits"`) || !strings.Contains(body, "TODO: GitHub lists no digest") {
		t.Errorf("pin snippet: %d %s", code, body)
	}
	if code, body = get("/facets"); code != 200 || !strings.Contains(body, `"piper": 3`) {
		t.Errorf("facets: %d %s", code, body)
	}
	if resp, err := http.Get(srv.URL + "/facets"); err != nil || resp.Header.Get("Access-Control-Allow-Origin") != "*" {
		t.Errorf("a GET must be readable from the app's page: %v", err)
	}
	if code, body = get("/"); code != 200 || !strings.Contains(body, "ONNX model catalog") {
		t.Errorf("index: %d", code)
	}
	resp, err := http.Post(srv.URL+"/refresh", "", nil)
	if err == nil && resp.Header.Get("Access-Control-Allow-Origin") != "" {
		t.Error("POST /refresh must not be open to other origins")
	}
	if err != nil || resp.StatusCode != 200 {
		t.Errorf("refresh: %v %v", err, resp)
	}
}
