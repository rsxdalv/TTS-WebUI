package modelcatalog

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

// liveHF answers Hugging Face's search: one ASR model the top list lacks, and
// the one the top list has. It counts the search requests.
func liveHF(t *testing.T, searches *atomic.Int32, failPipeline string) *httptest.Server {
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/models" {
			http.NotFound(w, r)
			return
		}
		q := r.URL.Query()
		if q.Get("search") == "" { // the list of the most downloaded: only whisper-tiny.en
			if q.Get("pipeline_tag") == "automatic-speech-recognition" {
				_, _ = io.WriteString(w, `[{"id":"Xenova/whisper-tiny.en","downloads":9,"tags":["en"],"pipeline_tag":"automatic-speech-recognition"}]`)
			} else {
				_, _ = io.WriteString(w, `[]`)
			}
			return
		}
		searches.Add(1)
		if q.Get("pipeline_tag") == failPipeline {
			http.Error(w, "limit", http.StatusTooManyRequests)
			return
		}
		if q.Get("pipeline_tag") == "automatic-speech-recognition" {
			_, _ = io.WriteString(w, `[{"id":"Xenova/whisper-tiny.en","downloads":9,"pipeline_tag":"automatic-speech-recognition"},{"id":"rare/whisper-nano","downloads":1,"likes":2,"tags":["license:mit"],"pipeline_tag":"automatic-speech-recognition"}]`)
			return
		}
		_, _ = io.WriteString(w, `[]`)
	}))
	t.Cleanup(ts.Close)
	return ts
}

func TestLiveSearch(t *testing.T) {
	var searches atomic.Int32
	hf := HFSource{BaseURL: liveHF(t, &searches, "").URL}
	srv := httptest.NewServer((&Server{
		Providers: []Provider{NewHF(hf, time.Hour, "")},
		HF:        &hf,
	}).Handler())
	defer srv.Close()
	get := func(path string) (int, string) {
		resp, err := http.Get(srv.URL + path)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		b, _ := io.ReadAll(resp.Body)
		return resp.StatusCode, string(b)
	}

	// without live, the model outside the top list is not found
	if _, body := get("/models?q=whisper"); strings.Contains(body, "rare/whisper-nano") || searches.Load() != 0 {
		t.Fatalf("no live search was asked for: %s", body)
	}
	// with live it is, once, and the one both have is not doubled
	code, body := get("/models?q=whisper&live=true")
	if code != 200 || !strings.Contains(body, "rare/whisper-nano") || !strings.Contains(body, `"total": 2`) {
		t.Fatalf("live: %d %s", code, body)
	}
	if !strings.Contains(body, `"name": "huggingface:search \"whisper\""`) {
		t.Errorf("the live search is listed as a source: %s", body)
	}
	if n := searches.Load(); n != int32(len(HFPipelines)) {
		t.Errorf("one search per pipeline, got %d", n)
	}
	// the same query again (any case or spacing) comes from the cache
	get("/models?q=+WHISPER&live=true")
	if n := searches.Load(); n != int32(len(HFPipelines)) {
		t.Errorf("a repeated query must not ask again, searches = %d", n)
	}
	// the filters still apply to what came back
	if _, body = get("/models?q=whisper&live=true&license=mit"); !strings.Contains(body, `"total": 1`) {
		t.Errorf("license filter on live results: %s", body)
	}
	// too short to be worth six requests
	before := searches.Load()
	get("/models?q=wh&live=true")
	if searches.Load() != before {
		t.Error("a query under MinLiveQuery must not be sent")
	}
	if code, _ = get("/models?q=whisper&live=maybe"); code != 400 {
		t.Errorf("bad live value: %d", code)
	}
}

func TestLiveSearchPartialAndTotalFailure(t *testing.T) {
	var searches atomic.Int32
	hf := HFSource{BaseURL: liveHF(t, &searches, "text-to-speech").URL}
	models, warn, err := hf.Search(context.Background(), "whisper", 50)
	if err != nil || len(models) != 2 || !strings.Contains(warn, "1 of 6") {
		t.Errorf("one failing pipeline is tolerated: n=%d warn=%q err=%v", len(models), warn, err)
	}

	down := HFSource{BaseURL: "http://127.0.0.1:1"}
	if _, _, err := down.Search(context.Background(), "whisper", 50); err == nil {
		t.Error("all searches failing is the error")
	}
	// the list still answers when live search is down, and says why
	srv := httptest.NewServer((&Server{
		Providers: []Provider{NewHF(HFSource{BaseURL: hf.BaseURL}, time.Hour, "")},
		HF:        &down,
	}).Handler())
	defer srv.Close()
	resp, err := http.Get(srv.URL + "/models?q=whisper&live=true")
	if err != nil || resp.StatusCode != 200 {
		t.Fatalf("a failed live search must not fail the search: %v %v", err, resp)
	}
	b, _ := io.ReadAll(resp.Body)
	if !strings.Contains(string(b), "last_error") || !strings.Contains(string(b), "Xenova/whisper-tiny.en") {
		t.Errorf("local results plus the live error: %s", b)
	}
}
