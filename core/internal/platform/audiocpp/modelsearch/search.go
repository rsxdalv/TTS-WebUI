// Package modelsearch is the audio.cpp model searcher: every model audio.cpp knows (all
// 152 families of its model_specs, every task, every package: formats, sizes, several GGUF
// files, community repos), each with tags ("test-model", "broken", "third-party", "gated",
// ...) to filter on. The list is catalog.json, written by core/cmd/audiocpp-models -all and
// embedded here; nothing in this package downloads a model. The main server mounts it at
// /api/go-data/audiocpp-search (react_ui_backend/core_audiocpp_search.go, switch
// core-audiocpp-search) for the page /audiocpp-search.
package modelsearch

import (
	_ "embed"
	"encoding/json"
	"net/http"
	"net/url"
	"sort"
	"strconv"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/audiocpp"
)

//go:embed catalog.json
var embedded []byte

// Embedded is the catalog that is compiled in, with each package's "offer" saying whether
// the app installs it.
func Embedded() (*Catalog, error) {
	c, err := Load(embedded)
	if err != nil {
		return nil, err
	}
	c.offerWhatTheAppInstalls()
	return c, nil
}

// The file's own "offer" is the generator's rule (a family's default GGUF package). The
// app installs less than that (only the tasks it can run, nothing withheld as broken) and a
// few packages more, so its own model list decides.
func (c *Catalog) offerWhatTheAppInstalls() {
	installed := map[string]bool{}
	for _, m := range audiocpp.Models {
		id := m.Source // a hand-written model names its package here
		if id == "" {
			id = strings.TrimPrefix(m.Package, "audiocpp_")
		}
		installed[id] = true
	}
	for i := range c.Families {
		for j := range c.Families[i].Packages {
			p := &c.Families[i].Packages[j]
			switch {
			case installed[p.ID]:
				p.Offer, p.Why = true, ""
			case p.Offer:
				p.Offer, p.Why = false, "the app does not install this model"
			}
		}
	}
}

// The catalog is the file audiocpp-models -all writes; only what the searcher shows is read.
type Catalog struct {
	Tag        string            `json:"audiocpp_tag"`
	Repo       string            `json:"hf_repo"`
	Revision   string            `json:"hf_revision"`
	Families   []Family          `json:"families"`
	Why        map[string]string `json:"skipped_why,omitempty"`
	LicenseDoc string            `json:"license_doc"`

	pkgTags map[string]bool // every tag some package has: those filter packages, the rest filter families
	hay     map[string]string
}

type Family struct {
	Family      string    `json:"family"`
	Name        string    `json:"name"`
	Description string    `json:"description,omitempty"`
	Status      string    `json:"status"`
	Tasks       []string  `json:"tasks"`
	Modes       []string  `json:"modes"`
	Languages   []string  `json:"languages,omitempty"`
	Voices      []string  `json:"voices,omitempty"`
	Reference   bool      `json:"reference,omitempty"`
	RefText     string    `json:"reference_text,omitempty"`
	License     string    `json:"license,omitempty"`
	Commercial  string    `json:"commercial_use,omitempty"`
	Source      string    `json:"weights_source,omitempty"`
	Spec        string    `json:"spec,omitempty"`
	Tags        []string  `json:"tags,omitempty"`
	NoPackage   string    `json:"no_package_why,omitempty"`
	Packages    []Package `json:"packages"`
}

type Package struct {
	ID        string   `json:"id"`
	Name      string   `json:"name"`
	Precision string   `json:"precision,omitempty"`
	Format    string   `json:"format,omitempty"`
	Default   bool     `json:"default,omitempty"`
	GGUFs     []string `json:"ggufs,omitempty"`
	GGUF      string   `json:"gguf,omitempty"`
	Files     []File   `json:"files"`
	SizeMB    int      `json:"size_mb"`
	Repo      string   `json:"repo,omitempty"`
	Revision  string   `json:"revision,omitempty"`
	RepoURL   string   `json:"repo_url,omitempty"`
	Tags      []string `json:"tags,omitempty"`
	Offer     bool     `json:"offer"`
	Why       string   `json:"why_not,omitempty"`
}

type File struct {
	Rel    string `json:"rel"`
	Path   string `json:"path"`
	SHA256 string `json:"sha256"`
	Size   int64  `json:"size"`
	URL    string `json:"url,omitempty"`
}

// Load reads a catalog.json written by audiocpp-models -all.
func Load(raw []byte) (*Catalog, error) {
	var c Catalog
	if err := json.Unmarshal(raw, &c); err != nil {
		return nil, err
	}
	c.pkgTags = map[string]bool{}
	c.hay = map[string]string{}
	for i := range c.Families {
		f := &c.Families[i]
		f.NoPackage = c.Why[f.Family]
		if f.Packages == nil {
			f.Packages = []Package{}
		}
		parts := []string{f.Family, f.Name, f.Description, f.Status, f.License, strings.Join(f.Tasks, " "), strings.Join(f.Modes, " "),
			strings.Join(f.Languages, " "), strings.Join(f.Voices, " "), strings.Join(f.Tags, " ")}
		for j := range f.Packages {
			p := &f.Packages[j]
			if p.Repo == "" {
				p.Repo, p.Revision = c.Repo, c.Revision
			}
			if p.Files == nil {
				p.Files = []File{}
			}
			p.RepoURL = "https://huggingface.co/" + p.Repo + "/tree/" + p.Revision
			for k := range p.Files {
				p.Files[k].URL = "https://huggingface.co/" + p.Repo + "/resolve/" + p.Revision + "/" + escapePath(p.Files[k].Path)
			}
			for _, t := range p.Tags {
				c.pkgTags[t] = true
			}
			parts = append(parts, p.ID, p.Name, p.Precision, p.Format, p.Repo)
		}
		c.hay[f.Family] = strings.ToLower(strings.Join(parts, " "))
	}
	return &c, nil
}

func escapePath(p string) string {
	parts := strings.Split(p, "/")
	for i := range parts {
		parts[i] = url.PathEscape(parts[i])
	}
	return strings.Join(parts, "/")
}

// Packages is how many packages the catalog lists.
func (c *Catalog) Packages() int {
	n := 0
	for _, f := range c.Families {
		n += len(f.Packages)
	}
	return n
}

// Query is what /models takes.
type Query struct {
	Q       string
	Family  string
	Task    string
	Status  string
	Lang    string
	Format  string
	Tags    []string // every one must be on the package (or the family, for family-level tags)
	NoTags  []string // none may be
	MaxMB   int      // 0: no limit
	MinMB   int
	Offered bool
	Sort    string // name | family | size | -size
	Limit   int
	Offset  int
}

func split(s string) []string {
	var out []string
	for _, p := range strings.Split(s, ",") {
		if p = strings.TrimSpace(p); p != "" {
			out = append(out, p)
		}
	}
	return out
}

func queryOf(v url.Values) Query {
	num := func(k string) int { n, _ := strconv.Atoi(v.Get(k)); return n }
	q := Query{Q: strings.ToLower(strings.TrimSpace(v.Get("q"))), Family: v.Get("family"), Task: v.Get("task"), Status: v.Get("status"),
		Lang: strings.ToLower(v.Get("lang")), Format: v.Get("format"), Tags: split(v.Get("tag")), NoTags: split(v.Get("no_tag")),
		MaxMB: num("max_mb"), MinMB: num("min_mb"), Offered: v.Get("offered") == "1" || v.Get("offered") == "true",
		Sort: v.Get("sort"), Limit: num("limit"), Offset: num("offset")}
	if q.Limit <= 0 || q.Limit > 500 {
		q.Limit = 100
	}
	return q
}

func has(list []string, s string) bool {
	for _, x := range list {
		if x == s {
			return true
		}
	}
	return false
}

// tagOK: a tag some package has is asked of each package; any other tag (status, licence
// class, no-package) of the family.
func (c *Catalog) tagsOK(f Family, p *Package, q Query) bool {
	for _, t := range q.Tags {
		if c.pkgTags[t] {
			if p == nil || !has(p.Tags, t) {
				return false
			}
		} else if !has(f.Tags, t) && f.Status != t {
			return false
		}
	}
	for _, t := range q.NoTags {
		if c.pkgTags[t] {
			if p != nil && has(p.Tags, t) {
				return false
			}
		} else if has(f.Tags, t) || f.Status == t {
			return false
		}
	}
	return true
}

// Search returns the families that match, each with only its matching packages.
func (c *Catalog) Search(q Query) (total int, items []Family) {
	words := strings.Fields(q.Q)
	var hit []Family
	for _, f := range c.Families {
		if q.Family != "" && f.Family != q.Family {
			continue
		}
		if q.Task != "" && !has(f.Tasks, q.Task) {
			continue
		}
		if q.Status != "" && f.Status != q.Status {
			continue
		}
		if q.Lang != "" && !hasLang(f.Languages, q.Lang) {
			continue
		}
		h := c.hay[f.Family]
		ok := true
		for _, w := range words {
			ok = ok && strings.Contains(h, w)
		}
		if !ok {
			continue
		}
		// A family with no package can only be asked for by family-level tags.
		out := f
		out.Packages = nil
		if len(f.Packages) == 0 {
			if q.Format != "" || q.MaxMB > 0 || q.MinMB > 0 || q.Offered || !c.tagsOK(f, nil, q) {
				continue
			}
			out.Packages = []Package{}
			hit = append(hit, out)
			continue
		}
		for i := range f.Packages {
			p := f.Packages[i]
			switch {
			case q.Format != "" && p.Format != q.Format:
			case q.MaxMB > 0 && p.SizeMB > q.MaxMB:
			case q.MinMB > 0 && p.SizeMB < q.MinMB:
			case q.Offered && !p.Offer:
			case !c.tagsOK(f, &p, q):
			default:
				out.Packages = append(out.Packages, p)
			}
		}
		if len(out.Packages) > 0 {
			hit = append(hit, out)
		}
	}
	smallest := func(f Family) int {
		if len(f.Packages) == 0 {
			return 0
		}
		m := f.Packages[0].SizeMB
		for _, p := range f.Packages {
			if p.SizeMB < m {
				m = p.SizeMB
			}
		}
		return m
	}
	sort.SliceStable(hit, func(i, j int) bool {
		switch q.Sort {
		case "size":
			return smallest(hit[i]) < smallest(hit[j])
		case "-size":
			return smallest(hit[i]) > smallest(hit[j])
		case "family":
			return hit[i].Family < hit[j].Family
		}
		return strings.ToLower(hit[i].Name) < strings.ToLower(hit[j].Name)
	})
	total = len(hit)
	if q.Offset > len(hit) {
		q.Offset = len(hit)
	}
	hit = hit[q.Offset:]
	if len(hit) > q.Limit {
		hit = hit[:q.Limit]
	}
	return total, hit
}

func hasLang(langs []string, want string) bool {
	for _, l := range langs {
		l = strings.ToLower(l)
		if l == want || strings.HasPrefix(l, want+"-") || strings.HasPrefix(l, want+"_") {
			return true
		}
	}
	return false
}

// Facets are the counts the page's pickers show.
type Facets struct {
	Families int            `json:"families"`
	Packages int            `json:"packages"`
	Tasks    map[string]int `json:"tasks"`
	Statuses map[string]int `json:"statuses"`
	Formats  map[string]int `json:"formats"`
	// Tags counts packages for a package tag and families for a family-level tag.
	Tags map[string]int `json:"tags"`
	// PackageTags lists which of Tags are package-level.
	PackageTags []string `json:"package_tags"`
}

func (c *Catalog) Facets() Facets {
	fc := Facets{Families: len(c.Families), Packages: c.Packages(), Tasks: map[string]int{}, Statuses: map[string]int{}, Formats: map[string]int{}, Tags: map[string]int{}}
	for _, f := range c.Families {
		for _, t := range f.Tasks {
			fc.Tasks[t]++
		}
		if f.Status != "" {
			fc.Statuses[f.Status]++
		}
		for _, t := range f.Tags {
			if !c.pkgTags[t] && t != f.Status {
				fc.Tags[t]++
			}
		}
		for _, p := range f.Packages {
			fc.Formats[p.Format]++
			for _, t := range p.Tags {
				fc.Tags[t]++
			}
		}
	}
	for t := range c.pkgTags {
		fc.PackageTags = append(fc.PackageTags, t)
	}
	sort.Strings(fc.PackageTags)
	return fc
}

// Handler serves the catalog: /, /models, /models/{family}, /facets. cors adds
// Access-Control-Allow-Origin: * for a page on another origin; the main server mounts it
// without (same origin).
func (c *Catalog) Handler(cors bool) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /{$}", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		_, _ = w.Write([]byte("audiocpp-search\n  GET /models?q=&family=&task=&status=&lang=&format=&tag=a,b&no_tag=a,b&max_mb=&min_mb=&offered=1&sort=name|family|size|-size&limit=&offset=\n  GET /models/{family}\n  GET /facets\n"))
	})
	mux.HandleFunc("GET /models", func(w http.ResponseWriter, r *http.Request) {
		total, items := c.Search(queryOf(r.URL.Query()))
		writeJSON(w, 200, map[string]any{"source": "audio.cpp " + c.Tag + ", Hugging Face " + c.Repo + "@" + c.Revision[:min(8, len(c.Revision))],
			"total": total, "items": items, "license_doc": c.LicenseDoc})
	})
	mux.HandleFunc("GET /models/{family}", func(w http.ResponseWriter, r *http.Request) {
		id := r.PathValue("family")
		for _, f := range c.Families {
			if f.Family == id {
				writeJSON(w, 200, f)
				return
			}
		}
		writeJSON(w, 404, map[string]string{"error": "no family " + id})
	})
	mux.HandleFunc("GET /facets", func(w http.ResponseWriter, r *http.Request) { writeJSON(w, 200, c.Facets()) })
	// cors is for a page of another origin that reads this from the browser. The list is
	// public data and the handler only reads, so then any page may.
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if cors {
			w.Header().Set("Access-Control-Allow-Origin", "*")
		}
		mux.ServeHTTP(w, r)
	})
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	enc := json.NewEncoder(w)
	enc.SetIndent("", "  ")
	_ = enc.Encode(v)
}
