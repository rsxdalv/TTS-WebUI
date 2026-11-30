package modelcatalog

import (
	"context"
	"encoding/json"
	"errors"
	"io"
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
		// other tasks
		{"sherpa-onnx-whisper-tiny.en.tar.bz2", "whisper", "whisper", "en", "", "", "", "", ""},
		{"sherpa-onnx-streaming-zipformer-en-2023-06-26.tar.bz2", "streaming-zipformer", "streaming-zipformer", "en", "2023-06-26", "", "", "", ""},
		{"sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8.tar.bz2", "nemo-parakeet", "nemo-parakeet", "", "", "", "int8", "", "v2"},
		{"silero_vad_v5.onnx", "silero", "silero", "", "", "", "", "", ""},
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
		"kitten-nano-en-v0_8-int8.tar.bz2": true, "silero_vad_v5.onnx": true, "espeak-ng-data.tar.bz2": false,
		"espeak-ng-data.zip": false, "trump.wav": false, "checksum.txt": false,
		"silero-vad-v4-rk3588.rknn": false, "sherpa-onnx-non-streaming-tts-x64-v1.9.22.exe": false,
	} {
		if IsModelAsset(name) != want {
			t.Errorf("IsModelAsset(%q) != %v", name, want)
		}
	}
}

func TestTasks(t *testing.T) {
	if TaskOfTag("asr-models") != TaskSTT || TaskOfTag("tts-models") != TaskTTS || TaskOfTag("nope") != "" {
		t.Error("TaskOfTag")
	}
	if taskOfAsset(TaskSTT, "silero_vad_v5.onnx") != TaskVAD || taskOfAsset(TaskSTT, "sherpa-onnx-whisper-tiny.tar.bz2") != TaskSTT {
		t.Error("the VADs of asr-models are not speech recognizers")
	}
	if hfTask("audio-to-audio") != TaskAudioConv || hfTask("text-to-audio") != TaskAudioGen {
		t.Error("hfTask")
	}
}

// releaseServer serves a fixed asset list and counts requests; it answers 304 to
// a matching ETag like GitHub does.
type releaseServer struct {
	hits, notModified atomic.Int32
	fail              atomic.Bool
}

func (r *releaseServer) ServeHTTP(w http.ResponseWriter, req *http.Request) {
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

func newTestCatalog(t *testing.T, r *releaseServer, ttl time.Duration, cache string) *Catalog[Asset] {
	ts := httptest.NewServer(r)
	t.Cleanup(ts.Close)
	return New(Source{Owner: "o", Repo: "r", Tag: "tts-models", BaseURL: ts.URL}, ttl, cache)
}

func TestCatalogCachesAndRevalidates(t *testing.T) {
	r := &releaseServer{}
	c := newTestCatalog(t, r, time.Hour, "")
	ctx := context.Background()
	sn, err := c.Get(ctx, false)
	if err != nil || len(sn.Entries) != 4 {
		t.Fatalf("entries = %d, err = %v (want 4: wav and espeak data are not models)", len(sn.Entries), err)
	}
	if e := sn.Entries[0]; e.Task != TaskTTS || e.Origin != "sherpa-onnx" || e.Release != "tts-models" {
		t.Errorf("an entry carries its release's task: %+v", e)
	}
	if _, err := c.Get(ctx, false); err != nil || r.hits.Load() != 1 {
		t.Fatalf("a fresh copy must not ask GitHub again, hits = %d", r.hits.Load())
	}
	if sn, err = c.Get(ctx, true); err != nil || r.notModified.Load() != 1 || sn.Stale || len(sn.Entries) != 4 {
		t.Fatalf("forced refresh: notModified=%d stale=%v err=%v", r.notModified.Load(), sn.Stale, err)
	}
}

func TestCatalogStaleWhenGitHubFails(t *testing.T) {
	r := &releaseServer{}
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
	r := &releaseServer{}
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

func hfServer(t *testing.T) *httptest.Server {
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.URL.Path == "/api/models" && r.URL.Query().Get("pipeline_tag") == "automatic-speech-recognition":
			_, _ = io.WriteString(w, `[{"id":"Xenova/whisper-tiny.en","likes":34,"downloads":982459,"tags":["onnx","en","license:apache-2.0","region:us","whisper"],"pipeline_tag":"automatic-speech-recognition","library_name":"transformers.js","lastModified":"2026-01-02T03:04:05.000Z"}]`)
		case r.URL.Path == "/api/models" && r.URL.Query().Get("pipeline_tag") == "text-to-audio":
			_, _ = io.WriteString(w, `[{"id":"Xenova/musicgen-small","likes":51,"downloads":3684,"tags":["onnx","music","license:cc-by-nc-4.0"],"pipeline_tag":"text-to-audio","library_name":"transformers.js","lastModified":"2026-02-02T03:04:05.000Z"}]`)
		case r.URL.Path == "/api/models":
			_, _ = io.WriteString(w, `[]`)
		case r.URL.Path == "/api/models/Xenova/whisper-tiny.en/tree/main":
			_, _ = io.WriteString(w, `[{"type":"directory","path":"onnx","size":0},{"type":"file","path":"config.json","size":100},{"type":"file","path":"onnx/model.onnx","size":900,"lfs":{"oid":"abc123"}}]`)
		default:
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(ts.Close)
	return ts
}

func TestHuggingFace(t *testing.T) {
	ts := hfServer(t)
	hf := HFSource{BaseURL: ts.URL}
	c := NewHF(hf, time.Hour, "")
	sn, err := c.Get(context.Background(), false)
	if err != nil || len(sn.Entries) != 2 {
		t.Fatalf("entries = %d, err = %v", len(sn.Entries), err)
	}
	e, _ := FindEntry(sn.Entries, "Xenova/whisper-tiny.en")
	if e.Task != TaskSTT || e.Origin != "huggingface" || e.License != "apache-2.0" || e.Language != "en" || e.Family != "xenova" ||
		e.Kind != "transformers.js" || e.Downloads != 982459 || e.Size != 0 || e.URL != "https://huggingface.co/Xenova/whisper-tiny.en" {
		t.Errorf("entry: %+v", e)
	}
	if strings.Join(e.Tags, ",") != "en,whisper" {
		t.Errorf("tags without the noise ones (onnx, region, license): %v", e.Tags)
	}
	files, err := hf.Files(context.Background(), "Xenova/whisper-tiny.en")
	if err != nil || len(files) != 2 || files[1].SHA256 != "abc123" || files[0].SHA256 != "" {
		t.Errorf("files: %+v %v", files, err)
	}
	for _, bad := range []string{"../etc/passwd", "a/b/c", "noslash", "a/b?x=1"} {
		if _, err := hf.Files(context.Background(), bad); err == nil {
			t.Errorf("%q must be refused", bad)
		}
	}
}

func testEntries(t *testing.T) []Entry {
	c := newTestCatalog(t, &releaseServer{}, time.Hour, "")
	sn, err := c.Get(context.Background(), false)
	if err != nil {
		t.Fatal(err)
	}
	hs, _ := NewHF(HFSource{BaseURL: hfServer(t).URL}, time.Hour, "").Get(context.Background(), false)
	return append(sn.Entries, hs.Entries...)
}

func TestSearch(t *testing.T) {
	entries := testEntries(t)
	names := func(q Query) string {
		var n []string
		for _, e := range Search(entries, q).Items {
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
		// the other task and the other source
		{Query{Task: "stt"}, "Xenova/whisper-tiny.en"},
		{Query{Origin: "huggingface", Sort: "likes"}, "Xenova/musicgen-small,Xenova/whisper-tiny.en"},
		{Query{Task: "audio-gen", License: "cc-by"}, "Xenova/musicgen-small"},
		{Query{Text: "music"}, "Xenova/musicgen-small"}, // from a tag
		{Query{Text: "english whisper"}, "Xenova/whisper-tiny.en"},
		// an entry of unknown size passes a size limit; it sorts after the known ones
		{Query{Origin: "huggingface", MaxMB: 1}, "Xenova/musicgen-small,Xenova/whisper-tiny.en"},
		{Query{Sort: "size", Limit: 1}, "kitten-nano-en-v0_8-int8"},
	} {
		if got := names(c.q); got != c.want {
			t.Errorf("%+v:\n got %s\nwant %s", c.q, got, c.want)
		}
	}
	if r := Search(entries, Query{Limit: 1, Offset: 99}); len(r.Items) != 0 || r.Total != 6 {
		t.Errorf("offset past the end: %+v", r)
	}
}

type failing struct{}

func (failing) Name() string { return "broken" }
func (failing) Get(context.Context, bool) (Snapshot, error) {
	return Snapshot{}, errors.New("no network")
}

func TestServer(t *testing.T) {
	gh := newTestCatalog(t, &releaseServer{}, time.Hour, "")
	hf := HFSource{BaseURL: hfServer(t).URL}
	srv := httptest.NewServer((&Server{
		Providers: []Provider{gh, NewHF(hf, time.Hour, ""), failing{}},
		HF:        &hf,
		PinnedURLs: func() map[string]bool {
			return map[string]bool{"https://x/kitten": true}
		},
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

	code, body := get("/models?pinned=true")
	if code != 200 || !strings.Contains(body, `"total": 1`) || !strings.Contains(body, "kitten-nano") {
		t.Errorf("pinned filter: %d %s", code, body)
	}
	// one source being down does not take the others with it, and is reported
	if !strings.Contains(body, `"name": "broken"`) || !strings.Contains(body, "no network") {
		t.Errorf("a failing source must be listed with its error: %s", body)
	}
	if code, body = get("/models?q=piper&limit=1"); code != 200 || !strings.Contains(body, `"total": 3`) {
		t.Errorf("search: %d %s", code, body)
	}
	if code, body = get("/models?task=stt"); code != 200 || !strings.Contains(body, "Xenova/whisper-tiny.en") {
		t.Errorf("task filter: %d %s", code, body)
	}
	if code, _ = get("/models?max_mb=abc"); code != 400 {
		t.Errorf("bad max_mb: %d", code)
	}
	if code, _ = get("/model?name=nope"); code != 404 {
		t.Errorf("unknown model: %d", code)
	}
	if code, body = get("/model?name=Xenova/whisper-tiny.en"); code != 200 || !strings.Contains(body, `"license": "apache-2.0"`) {
		t.Errorf("one: %d %s", code, body)
	}
	if code, body = get("/pin?name=vits-piper-en_US-amy-low"); code != 200 || !strings.Contains(body, `Kind:    "vits"`) || !strings.Contains(body, "TODO: GitHub lists no digest") {
		t.Errorf("pin snippet: %d %s", code, body)
	}
	if code, _ = get("/pin?name=Xenova/whisper-tiny.en"); code != 400 {
		t.Errorf("a repo has no pin snippet: %d", code)
	}
	if code, body = get("/files?name=Xenova/whisper-tiny.en"); code != 200 || !strings.Contains(body, `"abc123"`) || !strings.Contains(body, `"total_bytes": 1000`) {
		t.Errorf("files: %d %s", code, body)
	}
	if code, _ = get("/files?name=vits-piper-en_US-amy-low"); code != 400 {
		t.Errorf("files of a release asset: %d", code)
	}
	if code, _ = get("/files?name=some/other-repo"); code != 404 {
		t.Errorf("files of a repo the catalog does not list must be refused: %d", code)
	}
	if code, body = get("/facets"); code != 200 || !strings.Contains(body, `"piper": 3`) || !strings.Contains(body, `"stt": 1`) {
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

func TestServerAllSourcesDown(t *testing.T) {
	srv := httptest.NewServer((&Server{Providers: []Provider{failing{}}}).Handler())
	defer srv.Close()
	resp, err := http.Get(srv.URL + "/models")
	if err != nil || resp.StatusCode != http.StatusBadGateway {
		t.Errorf("want 502 when nothing loaded: %v %v", err, resp)
	}
}
