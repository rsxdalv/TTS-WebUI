package extcatalog

import (
	"context"
	"embed"
	"os"
	"path/filepath"
	"strings"
	"time"
)

// The web catalog's data (github.com/rsxdalv/tts-webui-extension-catalog, lib/) is held in the binary, so the
// catalog works on an install that has no clone of that repo (data/extensions-catalog/, which the launcher
// made and a fresh install does not have). A file on disk wins over the embedded copy of the same name.
// See documentation/core-rewrite/NATIVE-CATALOG.md.
//
//go:embed catalogdata/extensions.json catalogdata/extensions.external.json catalogdata/extensions.broken.json
var embeddedCatalog embed.FS

// catalogDir is where the clone keeps the files, relative to the project root.
var catalogDir = filepath.Join("data", "extensions-catalog", "lib")

// Source names of CatalogDoc.Source.
const (
	SourceEmbedded = "embedded" // all three files are the copy in the binary
	SourceDisk     = "disk"     // all three files are on disk
	SourceMixed    = "mixed"    // some of each
)

// catalogRead reads one of the catalog's files: the fetched one (catalogfetch.go), else the one in the clone on disk,
// else the embedded copy. An unreadable or invalid file is logged and the next one is used. source says which one
// was used (SourceFetched, SourceDisk or SourceEmbedded).
func (s *Store) catalogRead(name string) (doc *Obj, source string) {
	doc, source = s.catalogReadRaw(name)
	stripNameSuffix(doc)
	return doc, source
}

// uvSuffix was how the web catalog marked the engines that run in their own venv. Every engine does now, so the tag
// says nothing, and the upstream files (fetched or not) still carry it on some of them: it is dropped from the names
// on the way in.
const uvSuffix = " (uv)"

// stripNameSuffix removes uvSuffix from the name of every entry (an object with a package_name) in doc, in place.
func stripNameSuffix(v any) {
	switch x := v.(type) {
	case *Obj:
		if x == nil {
			return
		}
		if x.Str("package_name") != "" {
			if n := x.Str("name"); strings.HasSuffix(n, uvSuffix) {
				x.Set("name", strings.TrimSuffix(n, uvSuffix))
			}
		}
		for _, k := range x.Keys {
			stripNameSuffix(x.Vals[k])
		}
	case []any:
		for _, e := range x {
			stripNameSuffix(e)
		}
	}
}

func (s *Store) catalogReadRaw(name string) (doc *Obj, source string) {
	try := func(rel string) *Obj {
		b, err := os.ReadFile(filepath.Join(s.opts.Root, rel))
		if err != nil {
			if !os.IsNotExist(err) {
				s.opts.Logf("extcatalog: cannot read %s: %v", rel, err)
			}
			return nil
		}
		if v, perr := Parse(b); perr == nil {
			if o, ok := v.(*Obj); ok {
				return o
			}
		}
		s.opts.Logf("extcatalog: %s is not a JSON object", rel)
		return nil
	}
	if o := try(filepath.Join(fetchedDir, name)); o != nil {
		return o, SourceFetched
	}
	if s.opts.NoEmbeddedCatalog {
		return s.load(filepath.Join(catalogDir, name)), SourceEmbedded
	}
	if o := try(filepath.Join(catalogDir, name)); o != nil {
		return o, SourceDisk
	}
	b, err := embeddedCatalog.ReadFile("catalogdata/" + name)
	if err != nil {
		return newObj(), SourceEmbedded
	}
	v, err := Parse(b)
	o, ok := v.(*Obj)
	if err != nil || !ok {
		s.opts.Logf("extcatalog: embedded %s is not a JSON object", name)
		return newObj(), SourceEmbedded
	}
	return o, SourceEmbedded
}

// catalogLayer is the catalog's own list as the web catalog merges it (its lib/extensions-data.ts): the base file,
// then the catalog's additions (extensions.external.json: its groups are added, its decorators go in front).
// Interface and Decorators read this as their catalog layer.
func (s *Store) catalogLayer() *Obj {
	base, _ := s.catalogRead("extensions.json")
	ext, _ := s.catalogRead("extensions.external.json")
	return mergeCatalog(base, ext)
}

func mergeCatalog(base, ext *Obj) *Obj {
	out := newObj()
	for _, k := range base.Keys {
		out.Set(k, base.Vals[k])
	}
	groups := newObj()
	for _, doc := range []*Obj{base, ext} {
		if g, ok := doc.Vals["tabsInGroups"].(*Obj); ok {
			for _, k := range g.Keys {
				if _, dup := groups.Vals[k]; !dup {
					groups.Set(k, g.Vals[k])
				}
			}
		}
	}
	if len(groups.Keys) > 0 {
		out.Set("tabsInGroups", groups)
	}
	var deco []any
	for _, doc := range []*Obj{ext, base} {
		if a, ok := doc.Vals["decorators"].([]any); ok {
			deco = append(deco, a...)
		}
	}
	if deco != nil {
		out.Set("decorators", deco)
	}
	return out
}

// CatalogDoc is the answer of GET /api/extcatalog/catalog: the web catalog's document (its extensions-data.ts
// merge) with what the app knows about each entry.
type CatalogDoc struct {
	// Source is where the files came from: fetched, disk (the clone), embedded or mixed.
	Source string `json:"source"`
	// FetchedAt is when the fetched files were fetched (RFC 3339); "" when none were.
	FetchedAt string `json:"fetched_at,omitempty"`
	// TabsInGroups is the interface extensions by group (the group is a category: text-to-speech, tools, ...).
	TabsInGroups *Obj `json:"tabsInGroups"`
	// Decorators is the decorator extensions.
	Decorators []*Obj `json:"decorators"`
	// NotRecommended is the interface extensions the catalog keeps apart (tabs_not_recomended).
	NotRecommended []*Obj `json:"tabs_not_recomended"`
	// Broken is the entries known not to work (extensions.broken.json), listed apart and never offered to install.
	Broken []*Obj `json:"broken"`
	// InstallsError is why "installed" could not be read (pip), "" when it could. Entries then say not installed.
	InstallsError string `json:"installs_error,omitempty"`
}

// Catalog returns the catalog document. Each entry is a copy with "installed" and "version" added (the Installed
// page's answer for the package).
func (s *Store) Catalog(ctx context.Context) CatalogDoc {
	base, d1 := s.catalogRead("extensions.json")
	ext, d2 := s.catalogRead("extensions.external.json")
	broken, d3 := s.catalogRead("extensions.broken.json")
	merged := mergeCatalog(base, ext)
	in := s.Installs(ctx)
	over := newAppOverlay(s.load(baseFile))

	mark := func(list []*Obj) []*Obj {
		out := make([]*Obj, 0, len(list))
		for _, e := range list {
			c := newObj()
			for _, k := range e.Keys {
				c.Set(k, e.Vals[k])
			}
			over.apply(c)
			installed, version := in.Of(e.Str("package_name"), e.Str("proxy"))
			if in.Err != nil && NeedsPip(e.Str("package_name"), e.Str("proxy")) {
				installed, version = false, ""
			}
			c.Set("installed", installed)
			if version != "" {
				c.Set("version", version)
			}
			out = append(out, c)
		}
		return out
	}

	doc := CatalogDoc{Source: SourceMixed, TabsInGroups: newObj(), Broken: []*Obj{}}
	if d1 == d2 && d2 == d3 {
		doc.Source = d1
	}
	if fi, ok := s.readFetchedInfo(); ok && (d1 == SourceFetched || d2 == SourceFetched || d3 == SourceFetched) {
		doc.FetchedAt = fi.At.Format(time.RFC3339)
	}
	if in.Err != nil {
		doc.InstallsError = in.Err.Error()
	}
	if g, ok := merged.Vals["tabsInGroups"].(*Obj); ok {
		for _, k := range g.Keys {
			doc.TabsInGroups.Set(k, anyList(mark(entries(g.Vals[k]))))
		}
	}
	doc.Decorators = mark(entries(merged.Vals["decorators"]))
	doc.NotRecommended = mark(entries(merged.Vals["tabs_not_recomended"]))
	if g, ok := broken.Vals["tabsInGroups"].(*Obj); ok {
		for _, k := range g.Keys {
			doc.Broken = append(doc.Broken, mark(entries(g.Vals[k]))...)
		}
	}
	return doc
}

func anyList(in []*Obj) []any {
	out := make([]any, len(in))
	for i, e := range in {
		out[i] = e
	}
	return out
}
