package modelcatalog

import (
	"context"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"
)

type fixed struct{ snap Snapshot }

func (f *fixed) Name() string                                { return "fixed" }
func (f *fixed) Get(context.Context, bool) (Snapshot, error) { return f.snap, nil }

// The merged, annotated list is made once while the sources and the pinned set stay as they were.
func TestListIsBuiltOnceUntilASourceChanges(t *testing.T) {
	p := &fixed{snap: Snapshot{FetchedAt: time.Unix(100, 0), Entries: []Entry{{Name: "a", Origin: "sherpa-onnx"}, {Name: "b", Origin: "sherpa-onnx"}}}}
	var calls atomic.Int32
	pinned := map[string]bool{}
	s := &Server{Providers: []Provider{p}, Annotate: func(*Entry) { calls.Add(1) }, PinnedURLs: func() map[string]bool { return pinned }}
	h := s.Handler()
	ask := func() {
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/models?sort=name", nil))
		if w.Code != 200 {
			t.Fatal(w.Code, w.Body.String())
		}
	}
	ask()
	ask()
	ask()
	if got := calls.Load(); got != 2 {
		t.Fatalf("annotated %d entries in three requests, want 2 (one build)", got)
	}
	p.snap.FetchedAt = time.Unix(200, 0)
	ask()
	if got := calls.Load(); got != 4 {
		t.Fatalf("a refreshed source must rebuild: %d", got)
	}
	pinned["https://x"] = true
	ask()
	if got := calls.Load(); got != 6 {
		t.Fatalf("a changed pinned set must rebuild: %d", got)
	}
}
