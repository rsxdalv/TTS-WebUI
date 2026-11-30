package extcatalog

import (
	"context"
	"embed"
	"os"
	"path/filepath"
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

// catalogRead reads one of the catalog's files: the one on disk, else the embedded copy. An unreadable or invalid
// file on disk is logged and the embedded copy is used. disk says which one was used.
func (s *Store) catalogRead(name string) (doc *Obj, disk bool) {
	if s.opts.NoEmbeddedCatalog {
		rel := filepath.Join(catalogDir, name)
		return s.load(rel), false
	}
	if b, err := os.ReadFile(filepath.Join(s.opts.Root, catalogDir, name)); err == nil {
		if v, perr := Parse(b); perr == nil {
			if o, ok := v.(*Obj); ok {
				return o, true
			}
		}
		s.opts.Logf("extcatalog: %s is not a JSON object; using the embedded copy", filepath.Join(catalogDir, name))
	} else if !os.IsNotExist(err) {
		s.opts.Logf("extcatalog: cannot read %s: %v; using the embedded copy", filepath.Join(catalogDir, name), err)
	}
	b, err := embeddedCatalog.ReadFile("catalogdata/" + name)
	if err != nil {
		return newObj(), false
	}
	v, err := Parse(b)
	o, ok := v.(*Obj)
	if err != nil || !ok {
		s.opts.Logf("extcatalog: embedded %s is not a JSON object", name)
		return newObj(), false
	}
	return o, false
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
	// Source is where the files came from: embedded, disk or mixed.
	Source string `json:"source"`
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

	mark := func(list []*Obj) []*Obj {
		out := make([]*Obj, 0, len(list))
		for _, e := range list {
			c := newObj()
			for _, k := range e.Keys {
				c.Set(k, e.Vals[k])
			}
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
	switch {
	case d1 && d2 && d3:
		doc.Source = SourceDisk
	case !d1 && !d2 && !d3:
		doc.Source = SourceEmbedded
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
