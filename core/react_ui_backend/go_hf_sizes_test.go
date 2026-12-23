package react_ui_backend

import (
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

var (
	sizeSHA = strings.Repeat("a1", 32) // an LFS file's blob name
	sizeOID = strings.Repeat("b2", 20) // a small file's
)

// sizeHub answers the listing and records what it was asked.
type sizeHub struct {
	mu     sync.Mutex
	asked  []string
	auth   []string
	status int
	extra  string        // more fields of the listing, e.g. `"gated":"auto",`
	wait   chan struct{} // when set, an answer waits for it
}

func (s *sizeHub) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	s.asked = append(s.asked, r.URL.RequestURI())
	s.auth = append(s.auth, r.Header.Get("Authorization"))
	status, extra, wait := s.status, s.extra, s.wait
	s.mu.Unlock()
	if wait != nil {
		<-wait
	}
	if status != 0 {
		w.WriteHeader(status)
		return
	}
	_, _ = w.Write([]byte(`{` + extra + `"siblings":[{"rfilename":"model.bin","blobId":"ignored","size":1000,"lfs":{"sha256":"` + sizeSHA + `","size":1000}},{"rfilename":"config.json","blobId":"` + sizeOID + `","size":20}]}`))
}

func (s *sizeHub) requests() []string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return append([]string(nil), s.asked...)
}

// sizeSetup is a cache with one LFS file and one small file arriving, and the app pointed at hub.
func sizeSetup(t *testing.T, hub *sizeHub, env ...string) (url, repo string) {
	t.Helper()
	cache := t.TempDir()
	repo = filepath.Join(cache, "models--org--tiny")
	hfWrite(t, filepath.Join(repo, "blobs", sizeSHA+".0123abcd.incomplete"), strings.Repeat("x", 250))
	hfWrite(t, filepath.Join(repo, "blobs", sizeOID+".0123abcd.incomplete"), "12345")
	h := httptest.NewServer(hub)
	t.Cleanup(h.Close)
	environment := append([]string{"HF_HUB_CACHE=" + cache, "TORCH_HOME=" + filepath.Join(cache, "torch"), "HF_ENDPOINT=" + h.URL, "HF_TOKEN=secret"}, env...)
	app := httptest.NewServer(newHFCache(t.TempDir(), func(string) []string { return environment }, nil))
	t.Cleanup(app.Close)
	return app.URL + "/api/go-data/hf-cache/downloading", repo
}

func totals(t *testing.T, url string) map[string]float64 {
	t.Helper()
	code, got := hfDo(t, "GET", url, "", "")
	if code != 200 {
		t.Fatalf("%d %v", code, got)
	}
	out := map[string]float64{}
	for _, f := range got["files"].([]any) {
		m := f.(map[string]any)
		id, _, _ := strings.Cut(m["id"].(string), ".")
		out[id], _ = m["total"].(float64)
	}
	return out
}

func eventually(t *testing.T, what string, ok func() bool) {
	t.Helper()
	for deadline := time.Now().Add(5 * time.Second); !ok(); time.Sleep(5 * time.Millisecond) {
		if time.Now().After(deadline) {
			t.Fatalf("never: %s", what)
		}
	}
}

func TestHFDownloadingTotals(t *testing.T) {
	hub := &sizeHub{wait: make(chan struct{})}
	url, _ := sizeSetup(t, hub)

	// the Hub has not answered: the poll does, without a total
	for range 3 {
		if got := totals(t, url); got[sizeSHA] != 0 || got[sizeOID] != 0 {
			t.Fatalf("totals before the answer: %v", got)
		}
	}
	eventually(t, "the lookup starts", func() bool { return len(hub.requests()) > 0 })
	close(hub.wait)
	eventually(t, "both totals", func() bool { got := totals(t, url); return got[sizeSHA] == 1000 && got[sizeOID] == 20 })

	if got := hub.requests(); len(got) != 1 || got[0] != "/api/models/org/tiny/revision/main?blobs=true" {
		t.Fatalf("one request for the repository: %q", got)
	}
	if hub.auth[0] != "" {
		t.Fatal("a token was sent")
	}
}

func TestHFDownloadingTotalsFallBack(t *testing.T) {
	for name, c := range map[string]struct {
		hub *sizeHub
		env []string
	}{
		"gated":                {hub: &sizeHub{extra: `"gated":"auto",`}},
		"private":              {hub: &sizeHub{extra: `"private":true,`}},
		"refused":              {hub: &sizeHub{status: 401}},
		"rate limited":         {hub: &sizeHub{status: 429}},
		"offline":              {env: []string{"HF_HUB_OFFLINE=1"}},
		"transformers offline": {env: []string{"TRANSFORMERS_OFFLINE=true"}},
		"bad endpoint":         {env: []string{"HF_ENDPOINT=not an address"}},
	} {
		t.Run(name, func(t *testing.T) {
			if c.hub == nil {
				c.hub = &sizeHub{}
			}
			url, _ := sizeSetup(t, c.hub, c.env...)
			totals(t, url)
			if c.env == nil {
				eventually(t, "the lookup", func() bool { return len(c.hub.requests()) == 1 })
			}
			time.Sleep(50 * time.Millisecond)
			if got := totals(t, url); got[sizeSHA] != 0 || got[sizeOID] != 0 {
				t.Fatalf("totals: %v", got)
			}
			// a failure is not asked again at once, and offline asks nothing
			want := 1
			if c.env != nil {
				want = 0
			}
			time.Sleep(50 * time.Millisecond)
			if got := c.hub.requests(); len(got) != want {
				t.Fatalf("requests: %q", got)
			}
		})
	}
}

func TestHubListingURL(t *testing.T) {
	for repo, want := range map[string]string{
		"org/name":          "h/api/models/org/name/revision/main?blobs=true",
		"gpt2":              "h/api/models/gpt2/revision/main?blobs=true",
		"datasets/org/name": "h/api/datasets/org/name/revision/main?blobs=true",
		"spaces/org/name":   "h/api/spaces/org/name/revision/main?blobs=true",
		"org/na me":         "",
		"org/..":            "",
		"a/b/c":             "",
		"org/name?x=1":      "",
	} {
		if got := hubListingURL("h", repo); got != want {
			t.Errorf("%q: %q, want %q", repo, got, want)
		}
	}
}
