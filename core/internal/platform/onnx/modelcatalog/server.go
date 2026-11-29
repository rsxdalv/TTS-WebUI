package modelcatalog

import (
	"context"
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"time"
)

// Server is the HTTP face of a Catalog. It is a plain http.Handler so it can be
// run on its own (cmd/onnx-models) or, later, mounted under a prefix.
type Server struct {
	Catalog *Catalog
	// PinnedURLs says which archive URLs pin.go already installs; may be nil.
	PinnedURLs func() map[string]bool
}

// Handler routes:
//
//	GET  /                      a small search page
//	GET  /models?q=&family=&kind=&lang=&precision=&quality=&max_mb=&min_mb=&pinned=&sort=&limit=&offset=
//	GET  /models/{name}         one entry
//	GET  /models/{name}/pin     the start of a pin.go entry (text/plain)
//	GET  /facets                counts by family, kind, language, precision
//	POST /refresh               ask GitHub now, ignoring the ttl
func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /{$}", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = w.Write([]byte(indexHTML))
	})
	mux.HandleFunc("GET /models", s.search)
	mux.HandleFunc("GET /models/{name}", s.one)
	mux.HandleFunc("GET /models/{name}/pin", s.pin)
	mux.HandleFunc("GET /facets", s.facets)
	mux.HandleFunc("POST /refresh", s.refresh)
	// The app's page (another origin: its own port) reads this server from the
	// browser. The list is public release data, so reading is open to any page;
	// writing (POST /refresh) is not, and gets no CORS header.
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet {
			w.Header().Set("Access-Control-Allow-Origin", "*")
		}
		mux.ServeHTTP(w, r)
	})
}

type meta struct {
	Source    string    `json:"source"`
	FetchedAt time.Time `json:"fetched_at"`
	Stale     bool      `json:"stale"`
	LastError string    `json:"last_error,omitempty"`
}

func metaOf(sn Snapshot) meta {
	return meta{sn.Source, sn.FetchedAt, sn.Stale, sn.LastError}
}

// snapshot loads the catalog and marks the pinned entries.
func (s *Server) snapshot(ctx context.Context, force bool) (Snapshot, error) {
	sn, err := s.Catalog.Get(ctx, force)
	if err != nil {
		return sn, err
	}
	var pinned map[string]bool
	if s.PinnedURLs != nil {
		pinned = s.PinnedURLs()
	}
	es := make([]Entry, len(sn.Entries)) // a copy: the catalog's own list stays unmarked
	copy(es, sn.Entries)
	for i := range es {
		es[i].Pinned = pinned[es[i].URL]
	}
	sn.Entries = es
	return sn, nil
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
	sn, err := s.snapshot(r.Context(), false)
	if err != nil {
		fail(w, http.StatusBadGateway, err.Error())
		return
	}
	v := r.URL.Query()
	q := Query{
		Text: v.Get("q"), Family: v.Get("family"), Kind: v.Get("kind"), Language: v.Get("lang"),
		Precision: v.Get("precision"), Quality: v.Get("quality"), Sort: v.Get("sort"),
	}
	for name, dst := range map[string]*float64{"max_mb": &q.MaxMB, "min_mb": &q.MinMB} {
		if x := v.Get(name); x != "" {
			f, err := strconv.ParseFloat(x, 64)
			if err != nil || f < 0 {
				fail(w, http.StatusBadRequest, name+" must be a number of megabytes")
				return
			}
			*dst = f
		}
	}
	for name, dst := range map[string]*int{"limit": &q.Limit, "offset": &q.Offset} {
		if x := v.Get(name); x != "" {
			n, err := strconv.Atoi(x)
			if err != nil || n < 0 {
				fail(w, http.StatusBadRequest, name+" must be a non-negative integer")
				return
			}
			*dst = n
		}
	}
	if x := v.Get("pinned"); x != "" {
		b, err := strconv.ParseBool(x)
		if err != nil {
			fail(w, http.StatusBadRequest, "pinned must be true or false")
			return
		}
		q.Pinned = &b
	}
	writeJSON(w, http.StatusOK, struct {
		meta
		Result
	}{metaOf(sn), Search(sn.Entries, q)})
}

func (s *Server) one(w http.ResponseWriter, r *http.Request) {
	sn, err := s.snapshot(r.Context(), false)
	if err != nil {
		fail(w, http.StatusBadGateway, err.Error())
		return
	}
	e, err := sn.Find(r.PathValue("name"))
	if err != nil {
		fail(w, http.StatusNotFound, "no model named "+r.PathValue("name"))
		return
	}
	writeJSON(w, http.StatusOK, e)
}

func (s *Server) pin(w http.ResponseWriter, r *http.Request) {
	sn, err := s.snapshot(r.Context(), false)
	if err != nil {
		fail(w, http.StatusBadGateway, err.Error())
		return
	}
	e, err := sn.Find(strings.TrimSpace(r.PathValue("name")))
	if err != nil {
		fail(w, http.StatusNotFound, "no model named "+r.PathValue("name"))
		return
	}
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	_, _ = w.Write([]byte(PinSnippet(e) + "\n"))
}

func (s *Server) facets(w http.ResponseWriter, r *http.Request) {
	sn, err := s.snapshot(r.Context(), false)
	if err != nil {
		fail(w, http.StatusBadGateway, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, struct {
		meta
		Total int `json:"total"`
		Facets
	}{metaOf(sn), len(sn.Entries), CountFacets(sn.Entries)})
}

func (s *Server) refresh(w http.ResponseWriter, r *http.Request) {
	sn, err := s.snapshot(r.Context(), true)
	if err != nil {
		fail(w, http.StatusBadGateway, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, struct {
		meta
		Total int `json:"total"`
	}{metaOf(sn), len(sn.Entries)})
}

const indexHTML = `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
<title>ONNX model catalog</title>
<style>body{font:14px system-ui;margin:16px auto;max-width:960px;padding:0 16px}input,select{font:inherit;padding:4px;margin:0 4px 8px 0}
table{border-collapse:collapse;width:100%}td,th{text-align:left;padding:3px 8px;border-bottom:1px solid #8884}small{color:#888}</style>
<h1>ONNX model catalog</h1>
<input id=q placeholder="search: german piper, kokoro, amy..." size=34>
<select id=family><option value="">any family</option></select>
<input id=lang placeholder="lang (en, de_DE)" size=14>
<input id=max placeholder="max MB" size=7>
<select id=sort><option value=name>name</option><option value=size>smallest</option><option value=-size>largest</option><option value=downloads>most downloaded</option><option value=updated>newest</option></select>
<p id=info></p><table id=t></table>
<script>
const $=id=>document.getElementById(id);
async function facets(){const f=await (await fetch('facets')).json();
 for(const [k,n] of Object.entries(f.families).sort())$('family').add(new Option(k+' ('+n+')',k));}
async function go(){const p=new URLSearchParams({q:$('q').value,family:$('family').value,lang:$('lang').value,max_mb:$('max').value,sort:$('sort').value,limit:100});
 for(const [k,v] of [...p])if(!v)p.delete(k);
 const r=await (await fetch('models?'+p)).json();
 if(r.error){$('info').textContent=r.error;return}
 $('info').innerHTML=r.total+' matches'+(r.stale?' <b>(stale: '+r.last_error+')</b>':'')+' <small>'+r.source+', fetched '+r.fetched_at+'</small>';
 $('t').innerHTML='<tr><th>name<th>kind<th>lang<th>MB<th>dl<th></tr>'+r.items.map(e=>'<tr><td><a href="models/'+e.name+'/pin">'+e.name+'</a><td>'+e.kind+'<td>'+e.language+'<td>'+e.size_mb.toFixed(1)+'<td>'+e.downloads+'<td>'+(e.pinned?'pinned':'')).join('');}
for(const id of ['q','family','lang','max','sort'])$(id).addEventListener('input',()=>{clearTimeout(window.t);window.t=setTimeout(go,200)});
facets().then(go);
</script>`
