package modelcatalog

import (
	"context"
	"fmt"
	"net/url"
	"strings"
	"sync"
	"time"
)

// Search asks Hugging Face's own search for text, once per audio pipeline, for
// the models that carry the onnx tag: the way to find a model outside the
// most-downloaded lists of NewHF. Hugging Face matches the words against the
// repo id (all of them must occur), so "whisper tiny" finds whisper-tiny.en but a
// language word such as "german" finds nothing; the caller's own filter still
// applies to what comes back.
//
// The pipelines are asked at once. One failing is tolerated (the warning says
// so); all failing is the error.
func (s HFSource) Search(ctx context.Context, text string, perPipeline int) (models []HFModel, warning string, err error) {
	if perPipeline <= 0 || perPipeline > 200 {
		perPipeline = 50
	}
	type res struct {
		ms  []HFModel
		err error
	}
	out := make([]res, len(HFPipelines))
	var wg sync.WaitGroup
	for i, p := range HFPipelines {
		wg.Add(1)
		go func() {
			defer wg.Done()
			q := url.Values{}
			q.Set("search", text)
			q.Set("filter", "onnx")
			q.Set("pipeline_tag", p.Tag)
			q.Set("sort", "downloads")
			q.Set("direction", "-1")
			q.Set("limit", fmt.Sprint(perPipeline))
			for _, f := range []string{"downloads", "likes", "tags", "pipeline_tag", "library_name", "lastModified"} {
				q.Add("expand[]", f)
			}
			out[i].err = s.get(ctx, s.base()+"/api/models?"+q.Encode(), &out[i].ms)
		}()
	}
	wg.Wait()
	failed, ok := 0, 0
	var firstErr error
	for _, r := range out {
		if r.err != nil {
			failed++
			if firstErr == nil {
				firstErr = r.err
			}
			continue
		}
		ok++
		models = append(models, r.ms...)
	}
	if ok == 0 {
		return nil, "", firstErr
	}
	if failed > 0 {
		warning = fmt.Sprintf("%d of %d Hugging Face searches failed: %v", failed, len(out), firstErr)
	}
	return models, warning, nil
}

// MinLiveQuery is the shortest text sent to Hugging Face: one or two letters
// match thousands of repos and are not worth six requests.
const MinLiveQuery = 3

// liveCache remembers the answer to a query for a while, so typing, going back
// and refreshing do not each cost six requests (Hugging Face allows 500 per five
// minutes without a login).
type liveCache struct {
	ttl time.Duration
	now func() time.Time

	mu     sync.Mutex
	m      map[string]liveResult
	asking map[string]chan struct{} // closed when the ask for a query ends
}

type liveResult struct {
	at      time.Time
	entries []Entry
	warning string
	err     error
}

func normQuery(s string) string { return strings.Join(strings.Fields(strings.ToLower(s)), " ") }

// get returns the cached answer for text, or asks. A failed ask is cached for a
// short time too, so a down Hugging Face is not hit again on every keystroke.
func (c *liveCache) get(ctx context.Context, src HFSource, text string) (entries []Entry, warning string, err error) {
	key := normQuery(text)
	// /models and /facets ask for the same words at once: the second waits for the first
	done := make(chan struct{})
	for {
		c.mu.Lock()
		if r, ok := c.m[key]; ok {
			ttl := c.ttl
			if r.err != nil {
				ttl = 20 * time.Second
			}
			if c.now().Sub(r.at) < ttl {
				c.mu.Unlock()
				return r.entries, r.warning, r.err
			}
		}
		other, busy := c.asking[key]
		if !busy {
			if c.asking == nil {
				c.asking = map[string]chan struct{}{}
			}
			c.asking[key] = done
			c.mu.Unlock()
			break
		}
		c.mu.Unlock()
		select {
		case <-other:
		case <-ctx.Done():
			return nil, "", ctx.Err()
		}
	}
	defer func() {
		c.mu.Lock()
		delete(c.asking, key)
		c.mu.Unlock()
		close(done)
	}()

	models, warn, err := src.Search(ctx, key, 50)
	if ctx.Err() != nil { // the browser moved on: not an answer worth keeping
		return nil, "", ctx.Err()
	}
	r := liveResult{at: c.now(), warning: warn, err: err}
	for _, m := range models {
		r.entries = append(r.entries, hfEntry(m))
	}
	r.entries = uniq(r.entries)

	c.mu.Lock()
	if c.m == nil || len(c.m) >= 200 { // a few hundred queries: start over, no eviction order to keep
		c.m = map[string]liveResult{}
	}
	c.m[key] = r
	c.mu.Unlock()
	return r.entries, r.warning, r.err
}
