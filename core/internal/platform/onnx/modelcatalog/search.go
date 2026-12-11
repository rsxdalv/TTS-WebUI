package modelcatalog

import (
	"fmt"
	"sort"
	"strings"
)

// Query filters and orders entries. Zero values mean "any".
type Query struct {
	Text      string // every word must match the name, voice, language or family
	Family    string // piper, kitten, kokoro, ...
	Kind      string
	Task      string // tts, stt, vad, audio-gen, ... (tasks.go)
	Origin    string // sherpa-onnx or huggingface
	License   string // substring of the license, e.g. apache
	Language  string // en matches en_US and en_GB; en_US matches only en_US
	Precision string // "default" matches entries whose name says none
	Quality   string
	MaxMB     float64 // 0 = no limit; either bound leaves out an entry of unknown size (sizefilter.go)
	MinMB     float64
	Pinned    *bool
	Runnable  bool   // only what this app can run (runnable.go)
	Stack     bool   // builds of one model as one item (stack.go)
	Sort      string // name (default), size, -size, downloads, likes, updated
	Limit     int    // 0 = 50
	Offset    int
}

// languageNames lets people search "german" for de-*, since asset names carry
// only codes. It lists the languages the release has voices for.
var languageNames = map[string]string{
	"arabic": "ar", "bulgarian": "bg", "catalan": "ca", "chinese": "zh", "czech": "cs",
	"danish": "da", "dutch": "nl", "english": "en", "finnish": "fi", "french": "fr",
	"georgian": "ka", "german": "de", "greek": "el", "hindi": "hi", "hungarian": "hu",
	"icelandic": "is", "indonesian": "id", "italian": "it", "japanese": "ja", "kazakh": "kk",
	"korean": "ko", "latvian": "lv", "norwegian": "no", "persian": "fa", "polish": "pl",
	"portuguese": "pt", "romanian": "ro", "russian": "ru", "serbian": "sr", "slovak": "sk",
	"slovenian": "sl", "spanish": "es", "swahili": "sw", "swedish": "sv", "turkish": "tr",
	"ukrainian": "uk", "vietnamese": "vi", "welsh": "cy",
}

func (q Query) match(e Entry) bool {
	if q.Family != "" && !strings.EqualFold(e.Family, q.Family) {
		return false
	}
	if q.Kind != "" && !strings.EqualFold(e.Kind, q.Kind) {
		return false
	}
	if q.Task != "" && !strings.EqualFold(e.Task, q.Task) {
		return false
	}
	if q.Origin != "" && !strings.EqualFold(e.Origin, q.Origin) {
		return false
	}
	if !matchLicense(e, q.License) || !matchLanguage(e, q.Language) {
		return false
	}
	if q.Precision != "" {
		p := strings.ToLower(q.Precision)
		if p == "default" {
			p = ""
		}
		if e.Precision != p {
			return false
		}
	}
	if q.Quality != "" && !strings.EqualFold(e.Quality, q.Quality) {
		return false
	}
	if !matchSize(e, q.MinMB, q.MaxMB) || (q.Runnable && !matchRunnable(e)) {
		return false
	}
	if q.Pinned != nil && e.Pinned != *q.Pinned {
		return false
	}
	hay := lower(e.Name + " " + e.Language + " " + e.Voice + " " + e.Family + " " + e.Task + " " + strings.Join(e.Tags, " "))
	for _, w := range strings.Fields(strings.ToLower(q.Text)) {
		if strings.Contains(hay, w) {
			continue
		}
		if code, ok := languageNames[w]; ok && e.LangBase() == code {
			continue
		}
		return false
	}
	return true
}

// Result is a page of a search.
type Result struct {
	Total       int     `json:"total"`        // items before the page was cut: stacks with Query.Stack, models otherwise
	TotalModels int     `json:"total_models"` // matching models before stacking
	Offset      int     `json:"offset"`
	Limit       int     `json:"limit"`
	Items       []Entry `json:"items"`
}

// Search filters, sorts and pages the entries.
func Search(entries []Entry, q Query) Result {
	var hit []Entry
	for _, e := range entries {
		if q.match(e) {
			hit = append(hit, e)
		}
	}
	// an unknown size sorts after every known one, both ways
	bySize := func(desc bool) func(a, b Entry) bool {
		return func(a, b Entry) bool {
			if a.Size == 0 || b.Size == 0 {
				return a.Size != 0 && b.Size == 0
			}
			if desc {
				return a.Size > b.Size
			}
			return a.Size < b.Size
		}
	}
	// by name is by what the page shows: the title where there is one, the file or repo name between equal titles
	byName := func(a, b Entry) bool {
		x, y := lower(a.Title), lower(b.Title)
		if x == "" {
			x = lower(a.Name)
		}
		if y == "" {
			y = lower(b.Name)
		}
		if x != y {
			return x < y
		}
		return a.Name < b.Name
	}
	less := map[string]func(a, b Entry) bool{
		"name":      byName,
		"size":      bySize(false),
		"-size":     bySize(true),
		"downloads": func(a, b Entry) bool { return a.Downloads > b.Downloads },
		"likes":     func(a, b Entry) bool { return a.Likes > b.Likes },
		"updated":   func(a, b Entry) bool { return a.Updated.After(b.Updated) },
	}[q.Sort]
	if less == nil {
		less = byName
	}
	sort.SliceStable(hit, func(i, j int) bool { return less(hit[i], hit[j]) })

	// stacked before paging, so a page counts stacks
	models := len(hit)
	if q.Stack {
		hit = stackEntries(hit)
	}

	limit := q.Limit
	if limit <= 0 {
		limit = 50
	}
	if limit > 500 {
		limit = 500
	}
	off := q.Offset
	if off < 0 || off > len(hit) {
		off = 0
		if q.Offset > len(hit) {
			off = len(hit)
		}
	}
	end := min(off+limit, len(hit))
	return Result{Total: len(hit), TotalModels: models, Offset: off, Limit: limit, Items: append([]Entry{}, hit[off:end]...)}
}

// Facet counts, for the filters of a page.
type Facets struct {
	Tasks     map[string]int `json:"tasks"`
	Origins   map[string]int `json:"origins"`
	Families  map[string]int `json:"families"`
	Kinds     map[string]int `json:"kinds"`
	Languages map[string]int `json:"languages"` // by language without region
	Precision map[string]int `json:"precisions"`
	Licenses  map[string]int `json:"licenses"` // license.go
}

// CountFacets counts the entries by family, kind, language and precision.
func CountFacets(entries []Entry) Facets {
	f := Facets{
		Tasks: map[string]int{}, Origins: map[string]int{}, Families: map[string]int{}, Kinds: map[string]int{},
		Languages: map[string]int{}, Precision: map[string]int{}, Licenses: countLicenses(entries),
	}
	for _, e := range entries {
		f.Tasks[e.Task]++
		f.Origins[e.Origin]++
		f.Families[e.Family]++
		f.Kinds[e.Kind]++
		if l := e.LangBase(); l != "" {
			f.Languages[l]++
		}
		p := e.Precision
		if p == "" {
			p = "default"
		}
		f.Precision[p]++
	}
	return f
}

// PinSnippet is the start of a pin.go entry for e: the URL, checksum and size
// come from the release listing, everything a person has to judge is left as a
// TODO. It is a starting point for a reviewed change, never an install.
func PinSnippet(e Entry) (string, error) {
	if e.Origin == "huggingface" {
		return "", fmt.Errorf("%s is a Hugging Face repo with several files, not one archive: list them with /files?name=%s", e.Name, e.Name)
	}
	base := strings.TrimSuffix(e.Name, ".tar.bz2")
	base = strings.TrimSuffix(base, ".onnx")
	pkg := strings.NewReplacer("-", "_", ".", "_").Replace(base)
	sum := e.SHA256
	if sum == "" {
		sum = "TODO: GitHub lists no digest for this asset; hash the download yourself"
	}
	return fmt.Sprintf(`{
	Package: "tts_webui_onnx.%s",
	Dir:     "%s", // TODO: short, Windows paths
	Title:   "%s (ONNX)",
	Kind:    "%s", // TODO: modelArgs has to know this kind
	Archive: Archive{
		URL:    "%s",
		SHA256: "%s",
		Size:   %d,
	},
	Files:    []string{ /* TODO: list the extracted folder: model, tokens, data dir */ },
	Voices:   0, // TODO
	License:  "TODO: read the model card",
	Language: "%s",
}`, pkg, shortDir(base), base, e.Kind, e.URL, sum, e.Size, e.Language), nil
}

func shortDir(base string) string {
	s := strings.TrimPrefix(base, "vits-")
	if len(s) > 32 {
		s = s[:32]
	}
	return s
}
