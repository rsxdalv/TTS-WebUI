package modelcatalog

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Server is the HTTP face of several providers, merged into one list. It is a
// plain http.Handler so it can be run on its own (cmd/onnx-models) or mounted
// under a prefix, as the onnx platform does.
type Server struct {
	Providers []Provider
	// PinnedURLs says which archive URLs pin.go already installs; may be nil.
	PinnedURLs func() map[string]bool
	// Annotate, when set, is called on every entry of every answer: the app's own
	// knowledge of what it can run (engine, runnable, package id).
	Annotate func(*Entry)
	// HF is where /files asks for a repo's file list and where live search
	// (/models?live=true) asks for models; nil disables both.
	HF *HFSource
	// LiveTTL is how long a live search answer is reused (0 = 10 minutes).
	LiveTTL time.Duration

	liveOnce sync.Once
	live     liveCache

	// built is the last merged, annotated list and what it was made from: a request that finds the providers'
	// snapshots and the pinned set unchanged reuses it, because annotating a few thousand names is most of a request.
	mu    sync.Mutex
	built *builtList
}

type builtList struct {
	key string
	m   merged
	err error
}

func (s *Server) liveCache() *liveCache {
	s.liveOnce.Do(func() {
		s.live.ttl, s.live.now = s.LiveTTL, time.Now
		if s.live.ttl <= 0 {
			s.live.ttl = 10 * time.Minute
		}
	})
	return &s.live
}

// Handler routes (names go in the query, because a Hugging Face id has a slash):
//
//	GET  /                      a small search page
//	GET  /models?live=true&q=&task=&origin=&family=&kind=&lang=&license=&license_known=&precision=&streaming=&quality=&max_mb=&min_mb=&pinned=&runnable=&stack=&sort=&limit=&offset=
//	GET  /model?name=           one entry
//	GET  /pin?name=             the start of a pin.go entry (text/plain; sherpa-onnx files only)
//	GET  /files?name=           a Hugging Face repo's files with sizes and sha256
//	GET  /facets?...            counts by task, origin, family, kind, language, precision, license, streaming (takes the filters of /models)
//	POST /refresh               ask the sources now, ignoring the ttl
func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /{$}", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = w.Write([]byte(indexHTML))
	})
	mux.HandleFunc("GET /models", s.search)
	mux.HandleFunc("GET /model", s.one)
	mux.HandleFunc("GET /pin", s.pin)
	mux.HandleFunc("GET /files", s.files)
	mux.HandleFunc("GET /facets", s.facets)
	mux.HandleFunc("POST /refresh", s.refresh)
	// The app's page (another origin: its own port) reads this server from the
	// browser. The list is public data, so reading is open to any page; writing
	// (POST /refresh) is not, and gets no CORS header.
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet {
			w.Header().Set("Access-Control-Allow-Origin", "*")
		}
		mux.ServeHTTP(w, r)
	})
}

// SourceStatus is how one provider's list stands.
type SourceStatus struct {
	Name      string    `json:"name"`
	FetchedAt time.Time `json:"fetched_at"`
	Count     int       `json:"count"`
	Stale     bool      `json:"stale"`
	LastError string    `json:"last_error,omitempty"`
	Warning   string    `json:"warning,omitempty"`
}

type merged struct {
	Entries []Entry
	Sources []SourceStatus
}

// snapshot loads every provider at once and merges the lists; a provider that
// fails is reported in Sources and the others still answer. Only when nothing
// loaded is it an error. The pinned entries are marked.
func (s *Server) snapshot(ctx context.Context, force bool) (merged, error) {
	snaps := make([]Snapshot, len(s.Providers))
	errs := make([]error, len(s.Providers))
	var wg sync.WaitGroup
	for i, p := range s.Providers {
		wg.Add(1)
		go func() {
			defer wg.Done()
			snaps[i], errs[i] = p.Get(ctx, force)
		}()
	}
	wg.Wait()

	var pinned map[string]bool
	if s.PinnedURLs != nil {
		pinned = s.PinnedURLs()
	}
	key := buildKey(snaps, errs, pinned)
	s.mu.Lock()
	defer s.mu.Unlock()
	if b := s.built; b != nil && b.key == key {
		// a copy of the slices: a caller may sort or append to what it gets, and the cached list stays as built
		m := merged{Sources: append([]SourceStatus(nil), b.m.Sources...), Entries: append([]Entry(nil), b.m.Entries...)}
		return m, b.err
	}
	m, err := s.build(snaps, errs, pinned)
	s.built = &builtList{key: key, m: m, err: err}
	return m, err
}

// buildKey names what a merged list is made of: each provider's snapshot (when it was fetched and its state) and the
// pinned URLs. Annotate reads only the entry itself, so nothing else changes the list.
func buildKey(snaps []Snapshot, errs []error, pinned map[string]bool) string {
	var b strings.Builder
	for i, sn := range snaps {
		fmt.Fprintf(&b, "%d|%d|%d|%t|%s|%s|", i, sn.FetchedAt.UnixNano(), len(sn.Entries), sn.Stale, sn.LastError, sn.Warning)
		if errs[i] != nil {
			b.WriteString(errs[i].Error())
		}
		b.WriteByte(';')
	}
	urls := make([]string, 0, len(pinned))
	for u, on := range pinned {
		if on {
			urls = append(urls, u)
		}
	}
	sort.Strings(urls)
	b.WriteString(strings.Join(urls, ","))
	return b.String()
}

func (s *Server) build(snaps []Snapshot, errs []error, pinned map[string]bool) (merged, error) {
	var m merged
	var firstErr error
	for i, sn := range snaps {
		st := SourceStatus{Name: s.Providers[i].Name(), FetchedAt: sn.FetchedAt, Count: len(sn.Entries), Stale: sn.Stale, LastError: sn.LastError, Warning: sn.Warning}
		if errs[i] != nil {
			st.LastError = errs[i].Error()
			if firstErr == nil {
				firstErr = errs[i]
			}
		}
		m.Sources = append(m.Sources, st)
		for _, e := range sn.Entries { // e is a copy: the provider's own list stays unmarked
			e.Pinned = pinned[e.URL]
			s.annotate(&e)
			m.Entries = append(m.Entries, e)
		}
	}
	if len(m.Entries) == 0 && firstErr != nil {
		return m, firstErr
	}
	m.Entries = uniq(m.Entries)
	return m, nil
}

// annotate adds what a source does not say about an entry: what the app knows
// (Annotate), then what the catalog reads out of it. The order matters: the name
// is split (names.go) and grouped (grouping.go) after the fields they may read.
func (s *Server) annotate(e *Entry) {
	if s.Annotate != nil {
		s.Annotate(e)
	}
	markPrecision(e)
	markLanguages(e)
	markStreaming(e)
	describeName(e)
	groupName(e)
	markSample(e)
	markSampleRate(e)
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	enc := json.NewEncoder(w)
	enc.SetIndent("", "  ")
	_ = enc.Encode(v)
}

func fail(w http.ResponseWriter, code int, msg string) {
	writeJSON(w, code, map[string]string{"error": msg})
}

func (s *Server) search(w http.ResponseWriter, r *http.Request) {
	m, err := s.snapshot(r.Context(), false)
	if err != nil {
		fail(w, http.StatusBadGateway, err.Error())
		return
	}
	v := r.URL.Query()
	q, err := parseQuery(v)
	if err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	entries, sources, err := s.withLive(r.Context(), v, q, m)
	if err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, struct {
		Sources []SourceStatus `json:"sources"`
		Result
	}{sources, Search(entries, q)})
}

// withLive adds Hugging Face's own search to the list when ?live=true asks for
// it, for what the most-downloaded lists leave out. The local list comes first,
// so an entry both have is not doubled. The error is a bad ?live=.
func (s *Server) withLive(ctx context.Context, v url.Values, q Query, m merged) ([]Entry, []SourceStatus, error) {
	x := v.Get("live")
	if x == "" {
		return m.Entries, m.Sources, nil
	}
	on, err := strconv.ParseBool(x)
	if err != nil {
		return nil, nil, errors.New("live must be true or false")
	}
	if !on || s.HF == nil || len([]rune(strings.TrimSpace(q.Text))) < MinLiveQuery {
		return m.Entries, m.Sources, nil
	}
	live, warn, err := s.liveCache().get(ctx, *s.HF, q.Text)
	st := SourceStatus{Name: "huggingface:search " + strconv.Quote(normQuery(q.Text)), FetchedAt: time.Now(), Count: len(live), Warning: warn}
	if err != nil {
		st.LastError = err.Error()
	}
	annotated := make([]Entry, len(live)) // a copy: the cached answer stays as it came
	copy(annotated, live)
	for i := range annotated {
		s.annotate(&annotated[i])
	}
	return uniq(append(append([]Entry(nil), m.Entries...), annotated...)), append(append([]SourceStatus(nil), m.Sources...), st), nil
}

// entry loads the merged list and finds ?name=; when ok is false it has already
// written the error.
func (s *Server) entry(w http.ResponseWriter, r *http.Request) (Entry, bool) {
	m, err := s.snapshot(r.Context(), false)
	if err != nil {
		fail(w, http.StatusBadGateway, err.Error())
		return Entry{}, false
	}
	name := strings.TrimSpace(r.URL.Query().Get("name"))
	e, err := FindEntry(m.Entries, name)
	if err != nil {
		fail(w, http.StatusNotFound, "no model named "+name)
		return Entry{}, false
	}
	return e, true
}

func (s *Server) one(w http.ResponseWriter, r *http.Request) {
	if e, ok := s.entry(w, r); ok {
		writeJSON(w, http.StatusOK, e)
	}
}

func (s *Server) pin(w http.ResponseWriter, r *http.Request) {
	e, ok := s.entry(w, r)
	if !ok {
		return
	}
	text, err := PinSnippet(e)
	if err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	_, _ = w.Write([]byte(text + "\n"))
}

// files lists a Hugging Face repo, only of an entry the catalog lists (so it is
// not a way to read any repo through this server).
func (s *Server) files(w http.ResponseWriter, r *http.Request) {
	e, ok := s.entry(w, r)
	if !ok {
		return
	}
	if e.Origin != "huggingface" || s.HF == nil {
		fail(w, http.StatusBadRequest, e.Name+" is not a Hugging Face repo: it is one file, see /model")
		return
	}
	files, err := s.HF.Files(r.Context(), e.Name)
	if err != nil {
		fail(w, http.StatusBadGateway, err.Error())
		return
	}
	var total int64
	for _, f := range files {
		total += f.Size
	}
	writeJSON(w, http.StatusOK, map[string]any{"name": e.Name, "total_bytes": total, "total_mb": float64(total) / (1 << 20), "files": files})
}

// facets counts for the filters in the query (the same as /models takes).
func (s *Server) facets(w http.ResponseWriter, r *http.Request) {
	v := r.URL.Query()
	q, err := parseQuery(v)
	if err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	m, err := s.snapshot(r.Context(), false)
	if err != nil {
		fail(w, http.StatusBadGateway, err.Error())
		return
	}
	entries, sources, err := s.withLive(r.Context(), v, q, m)
	if err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, struct {
		Sources []SourceStatus `json:"sources"`
		Total   int            `json:"total"`
		Facets
	}{sources, len(entries), filteredFacets(entries, q)})
}

func (s *Server) refresh(w http.ResponseWriter, r *http.Request) {
	m, err := s.snapshot(r.Context(), true)
	if err != nil {
		fail(w, http.StatusBadGateway, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, struct {
		Sources []SourceStatus `json:"sources"`
		Total   int            `json:"total"`
	}{m.Sources, len(m.Entries)})
}

// indexHTML is a bare search page for trying the server from a browser; the
// app's own page is frontend/src/pages/onnxSearch.tsx (parts in components/onnx/search).
const indexHTML = `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
<title>ONNX model catalog</title>
<style>body{font:14px system-ui;margin:16px auto;max-width:1000px;padding:0 16px}input,select{font:inherit;padding:4px;margin:0 4px 8px 0}
table{border-collapse:collapse;width:100%}td,th{text-align:left;padding:3px 8px;border-bottom:1px solid #8884}small{color:#888}</style>
<h1>ONNX model catalog</h1>
<input id=q placeholder="search: german piper, whisper, musicgen..." size=34>
<select id=task><option value="">any task</option></select>
<select id=origin><option value="">any source</option><option>sherpa-onnx</option><option>huggingface</option></select>
<input id=lang placeholder="lang" size=8><input id=license placeholder="license" size=10><input id=max placeholder="max MB" size=7>
<select id=sort><option value=name>name</option><option value=downloads>most downloaded</option><option value=likes>most liked</option><option value=size>smallest</option><option value=-size>largest</option><option value=updated>newest</option></select>
<p id=info></p><table id=t></table>
<script>
const $=id=>document.getElementById(id);
async function init(){const f=await (await fetch('facets')).json();
 for(const [k,n] of Object.entries(f.tasks).sort())$('task').add(new Option(k+' ('+n+')',k));}
async function go(){const p=new URLSearchParams({q:$('q').value,task:$('task').value,origin:$('origin').value,lang:$('lang').value,license:$('license').value,max_mb:$('max').value,sort:$('sort').value,limit:200,live:'true'});
 for(const [k,v] of [...p])if(!v)p.delete(k);
 const r=await (await fetch('models?'+p)).json();
 if(r.error){$('info').textContent=r.error;return}
 $('info').innerHTML=r.total+' matches '+r.sources.map(s=>'<small>'+s.name+': '+s.count+(s.last_error?' <b>'+s.last_error+'</b>':'')+'</small>').join(' ');
 $('t').innerHTML='<tr><th>name<th>task<th>lang<th>license<th>MB<th>downloads</tr>'+r.items.map(e=>'<tr><td><a href="'+e.url+'">'+e.name+'</a><td>'+e.task+'<td>'+e.language+'<td>'+e.license+'<td>'+(e.size?e.size_mb.toFixed(1):'?')+'<td>'+e.downloads).join('');}
for(const id of ['q','task','origin','lang','license','max','sort'])$(id).addEventListener('input',()=>{clearTimeout(window.t);window.t=setTimeout(go,200)});
init().then(go);
</script>`
