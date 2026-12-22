package react_ui_backend

// A paged History list, beside data_outputs.go (the old one, which parses the
// JSON of every folder and sends all of them). This one costs what the page
// costs, not what the history costs:
//
//   - the folders are listed (one readdir, no file reads) and ordered by the
//     timestamp in their name, newest first, which is how the History tab of
//     Gradio orders them (history.Rows);
//   - only the folders of the requested page are opened.
//
// GET /api/go-data/outputs-page/{name}?limit=50&before=<folder name>
//
//	{"items": [...], "total": <folders in the collection>, "next": "<folder>"|null}
//
// The items are the same objects data_outputs.go sends, so the same card shows
// them. `next` is the last folder this page looked at: ask for the page after
// it with before=<next>. A cursor is a folder name, not an offset, so a
// generation made or deleted between two requests does not repeat or skip an
// item. `total` counts folders, not items: a folder without a readable
// <name>.json, or one whose JSON has no "date", is left out like the old list
// leaves it out, so a page can hold fewer items than `limit` and still have a
// `next`.
//
// An item has "image" (the same kind of path as "filename") when the folder has
// <name>.png next to its audio. With images=1 only such folders are listed, for
// the Gallery view (the "Gallery History" tab of Gradio): the PNG is looked for
// before the JSON is opened, so skipping the folders without one is cheap.
//
// The name rules are data_outputs.go's: one path segment, no leading ".".

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strconv"

	"github.com/rsxdalv/TTS-WebUI/core/react_ui_backend/jsjson"
)

func init() {
	RegisterClaim(Claim{
		Switch: "data-outputs-page",
		Patterns: []string{
			"GET /api/go-data/outputs-page/{name}",
			// A collection the user made: collections/<name>.
			"GET /api/go-data/outputs-page/collections/{sub}",
		},
		Handler: newDataOutputsPage,
	})
	RegisterClaim(Claim{
		Switch:   "data-outputs-collections",
		Patterns: []string{"GET /api/go-data/outputs-collections"},
		Handler:  newDataOutputsCollections,
	})
}

// newDataOutputsCollections lists the collections the History page can show:
// "outputs", "favorites", then "collections/<name>" sorted, the same list as
// get_collections() of the Gradio History tab (history.Store.Collections).
func newDataOutputsCollections(deps Deps) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		out := []string{"outputs", "favorites"}
		ents, _ := os.ReadDir(filepath.Join(deps.Root, "collections"))
		var names []string
		for _, e := range ents {
			if n := e.Name(); e.IsDir() && validCollectionName(n) {
				names = append(names, n)
			}
		}
		sort.Strings(names)
		for _, n := range names {
			out = append(out, "collections/"+n)
		}
		b, _ := json.Marshal(out)
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_, _ = w.Write(b)
	})
}

const (
	outputsPageDefault = 50
	outputsPageMax     = 200
)

func newDataOutputsPage(deps Deps) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		name, sub := r.PathValue("name"), r.PathValue("sub")
		if sub != "" {
			// The second pattern, collections/<sub>; name is empty there.
			if !validCollectionName(sub) {
				http.NotFound(w, r)
				return
			}
			name = "collections/" + sub
		} else if !validCollectionName(name) {
			http.NotFound(w, r)
			return
		}
		limit := outputsPageDefault
		if v := r.URL.Query().Get("limit"); v != "" {
			n, err := strconv.Atoi(v)
			if err != nil || n < 1 {
				http.Error(w, "limit must be a positive number", http.StatusBadRequest)
				return
			}
			limit = min(n, outputsPageMax)
		}
		before := r.URL.Query().Get("before")
		if before != "" && !validCollectionName(before) {
			http.Error(w, "before must be a folder name", http.StatusBadRequest)
			return
		}
		items, total, next := outputsPage(deps.Root, name, before, limit, r.URL.Query().Get("images") == "1")
		nextJSON := "null"
		if next != "" {
			b, _ := json.Marshal(next)
			nextJSON = string(b)
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_, _ = w.Write([]byte(`{"items":` + jsjson.Stringify(items) + `,"total":` + strconv.Itoa(total) + `,"next":` + nextJSON + `}`))
	})
}

// folderKey orders the folders of a collection: the timestamp of the name
// (empty when it has none, which sorts last), then the name.
type folderKey struct{ stamp, name string }

func newFolderKey(name string) folderKey {
	return folderKey{stamp: metadataDateRE.FindString(name), name: name}
}

func (a folderKey) newerThan(b folderKey) bool {
	if a.stamp != b.stamp {
		return a.stamp > b.stamp
	}
	return a.name > b.name
}

// outputsPage lists up to limit items of collection that come after the folder
// `before` (from the start when it is empty), newest first. With imagesOnly the
// folders that have no PNG are left out.
func outputsPage(root, collection, before string, limit int, imagesOnly bool) (items []any, total int, next string) {
	items = []any{}
	base := filepath.Join(root, collection)
	ents, err := os.ReadDir(base)
	if err != nil {
		return items, 0, ""
	}
	keys := make([]folderKey, 0, len(ents))
	for _, e := range ents {
		// Only real folders; a name the path rules refuse is not listed.
		if n := e.Name(); e.IsDir() && validCollectionName(n) {
			keys = append(keys, newFolderKey(n))
		}
	}
	sort.Slice(keys, func(i, j int) bool { return keys[i].newerThan(keys[j]) })
	total = len(keys)

	start := 0
	if before != "" {
		c := newFolderKey(before)
		// The first folder that is older than the cursor; the cursor folder
		// itself may be gone by now.
		start = sort.Search(len(keys), func(i int) bool { return c.newerThan(keys[i]) })
	}
	for i := start; i < len(keys); i++ {
		if len(items) == limit {
			return items, total, keys[i-1].name
		}
		dirname := keys[i].name
		hasImage := false
		if fi, err := os.Stat(filepath.Join(base, dirname, dirname+".png")); err == nil && fi.Mode().IsRegular() {
			hasImage = true
		}
		if imagesOnly && !hasImage {
			continue
		}
		raw, err := os.ReadFile(filepath.Join(base, dirname, dirname+".json"))
		if err != nil {
			continue
		}
		parsed, err := jsjson.Parse(raw)
		if err != nil {
			continue
		}
		obj, isObj := parsed.(*jsjson.Object)
		if !isObj {
			continue
		}
		item := generateResult(obj, collection, dirname, filepath.Join(base, dirname))
		if date, _ := item.Lookup("date"); !truthy(date) {
			continue
		}
		if hasImage {
			item.Set("image", filepath.ToSlash(filepath.Join("api", "webui-generations", collection, dirname, dirname+".png")))
		}
		items = append(items, item)
	}
	return items, total, ""
}
