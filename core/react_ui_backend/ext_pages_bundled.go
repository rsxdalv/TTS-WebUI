package react_ui_backend

// Pages an engine brings with it (EXT-PAGES.md, "Shipped with an engine"). A Python extension that is installed in its own
// environment may carry a UI as data inside its package:
//
//	<root>/.venvs/<pkg>/Lib/site-packages/<pkg as a path>/ui/
//	    extension.json   the record, as the installer's folder has it (id, name, ext, permissions, nav)
//	    page.json        the page (schema 1)
//	    logic.js         its sandboxed logic (optional)
//
// (lib/python3.x/site-packages on Linux and macOS.) Nothing is installed or approved separately: the user installed the
// extension, which already runs Python on this computer, and its page is the less powerful thing, data the host checks
// and a record that is checked by the same rules as any page's (extPageEntryProblems). Two differences, both to the
// page's disadvantage: the record's pkg is the environment's own package, whatever the file says (a page cannot claim
// another extension's mount), and a page the user installed by hand with the same id wins (the user's own choice, and
// the way to replace a bundled page). The host serves the files from the package folder itself, so an update of the
// extension is an update of its page.

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"sort"
	"strings"
)

// extVenvsDir is where the Go core makes each extension's own environment, under the install root.
const extVenvsDir = ".venvs"

// bundledUIDir is the folder of a package that holds its page.
const bundledUIDir = "ui"

// sitePackages are the site-packages folders of a virtual environment, whichever layout it has.
func sitePackages(venv string) []string {
	out := []string{filepath.Join(venv, "Lib", "site-packages")}
	if m, err := filepath.Glob(filepath.Join(venv, "lib", "python3*", "site-packages")); err == nil {
		sort.Strings(m)
		out = append(out, m...)
	}
	return out
}

// bundled lists the pages the installed extensions carry, each checked like any entry; one that does not hold is left out.
func (p *extPages) bundled() []extPageEntry {
	venvs, err := os.ReadDir(filepath.Join(p.root, extVenvsDir))
	if err != nil {
		return nil
	}
	off := p.disabledPackages()
	var out []extPageEntry
	for _, v := range venvs {
		pkg := v.Name()
		if !v.IsDir() || !extPagePkgName.MatchString(pkg) || off[pkg] {
			continue
		}
		if e, ok := p.bundledOf(pkg); ok {
			out = append(out, e)
		}
	}
	return out
}

// bundledOf reads the page of one extension package; ok is false when it carries none or its record cannot be read.
func (p *extPages) bundledOf(pkg string) (extPageEntry, bool) {
	rel := strings.ReplaceAll(pkg, ".", "/")
	for _, site := range sitePackages(filepath.Join(p.root, extVenvsDir, pkg)) {
		ui := filepath.Join(site, filepath.FromSlash(rel), bundledUIDir)
		dir, err := filepath.Rel(p.root, ui)
		if err != nil {
			continue
		}
		// resolved as an installed page's folder is: an install root reached through a link (or a Windows short name)
		// is not a way out of the folder
		realUI, ok := (&extModules{root: p.root}).resolveDir(filepath.ToSlash(dir))
		if !ok {
			continue
		}
		real, ok := resolveInside(realUI, "extension.json")
		if !ok {
			continue
		}
		st, err := os.Stat(real)
		if err != nil || !st.Mode().IsRegular() || st.Size() > extPageMaxBytes {
			continue
		}
		data, err := os.ReadFile(real)
		if err != nil {
			continue
		}
		var rec ExtPageRecord
		dec := json.NewDecoder(bytes.NewReader(data))
		dec.DisallowUnknownFields()
		if dec.Decode(&rec) != nil {
			continue
		}
		e := extPageEntry{ID: rec.ID, Name: rec.Name, Dir: filepath.ToSlash(dir), Page: "page.json", Pkg: pkg, Ext: rec.Ext, Permissions: rec.Permissions, Nav: rec.Nav, Bundled: true}
		if rec.Pkg != "" && rec.Pkg != pkg {
			continue // a page cannot name another extension's mount
		}
		if _, err := os.Stat(filepath.Join(ui, "logic.js")); err == nil {
			e.Logic = "logic.js"
		}
		if p.problem(&e) != "" {
			continue
		}
		return e, true
	}
	return extPageEntry{}, false
}

// disabledPackages are the extensions the user turned off (config.json, "extensions": {"disabled": [...]}). A disabled
// extension does not load, so the page it carries is not listed either. An unreadable file lists nothing as disabled.
func (p *extPages) disabledPackages() map[string]bool {
	data, err := os.ReadFile(filepath.Join(p.root, "config.json"))
	if err != nil {
		return nil
	}
	var cfg struct {
		Extensions struct {
			Disabled []any `json:"disabled"`
		} `json:"extensions"`
	}
	if json.Unmarshal(data, &cfg) != nil {
		return nil
	}
	out := map[string]bool{}
	for _, d := range cfg.Extensions.Disabled {
		if name, ok := d.(string); ok {
			out[name] = true
		}
	}
	return out
}
