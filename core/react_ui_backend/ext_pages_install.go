package react_ui_backend

// Installing, listing and removing the pages extensions bring (EXT-PAGES.md). The source is a built folder on this
// computer:
//
//	page.json        the page (schema 1)
//	logic.js         its sandboxed logic (optional)
//	extension.json   the record: {"id","name","pkg","ext":{...},"permissions":{"host":[],"logic":[]}}
//
// Installing is two steps so that what the user approved is what gets installed. PreviewExtPage reads the three
// files, checks them and answers with the record and a digest of all three; InstallExtPage reads them again and
// installs only if the digest is the same. Only those files are copied (from the bytes that were hashed, not
// re-read from the folder), into <root>/extensions-pages/<id>/, and the record is added under "pages" in
// extensions.frontend.json, keeping the file's other keys (the add-on modules' list among them).

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path"
	"path/filepath"
	"strings"
	"sync"
	"unicode"
)

// ExtPagesDir is where installed pages live, under the install root. It is not the add-ons' folder
// (extensions-ui): a page and an add-on may use the same id.
const ExtPagesDir = "extensions-pages"

var extPagesListMu sync.Mutex

// ExtPageRecord is the record as the folder's extension.json says it, and as the installer shows it.
type ExtPageRecord struct {
	ID          string                     `json:"id"`
	Name        string                     `json:"name,omitempty"`
	Pkg         string                     `json:"pkg,omitempty"`
	Ext         map[string]extPageEndpoint `json:"ext"`
	Permissions extPagePermissions         `json:"permissions"`
	Nav         *extPageNav                `json:"nav,omitempty"`
}

// ExtPagePreview is what checking a folder found. Nothing of the folder was changed.
type ExtPagePreview struct {
	OK       bool     `json:"ok"`
	Problems []string `json:"problems"`
	// Record and Page are set when the files could be read, even if they have problems.
	Record   *ExtPageRecord  `json:"record,omitempty"`
	Page     json.RawMessage `json:"page,omitempty"`
	HasLogic bool            `json:"has_logic"`
	// Digest names exactly these three files; InstallExtPage takes it back.
	Digest string `json:"digest,omitempty"`

	recordBytes, pageBytes, logicBytes []byte
}

// ExtPageInfo is one line of the installed list.
type ExtPageInfo struct {
	ID          string                     `json:"id"`
	Name        string                     `json:"name,omitempty"`
	Pkg         string                     `json:"pkg,omitempty"`
	Dir         string                     `json:"dir"`
	Ext         map[string]extPageEndpoint `json:"ext"`
	Permissions extPagePermissions         `json:"permissions"`
	HasLogic    bool                       `json:"has_logic"`
	Nav         *extPageNav                `json:"nav,omitempty"`
	// Bundled: the page comes with an installed extension (its package), not from the installer; Remove does not apply.
	Bundled bool `json:"bundled,omitempty"`
	// Problem says why the host does not serve the entry; empty when it does.
	Problem string `json:"problem,omitempty"`
}

func readSourceFile(dir, name string, required bool) ([]byte, string) {
	p := filepath.Join(dir, name)
	st, err := os.Lstat(p)
	if errors.Is(err, os.ErrNotExist) {
		if required {
			return nil, name + " is missing"
		}
		return nil, ""
	}
	if err != nil {
		return nil, name + ": " + err.Error()
	}
	if !st.Mode().IsRegular() {
		return nil, name + " is not a plain file (a link or a folder is refused)"
	}
	if st.Size() > extPageMaxBytes {
		return nil, fmt.Sprintf("%s is over %d bytes", name, extPageMaxBytes)
	}
	b, err := os.ReadFile(p)
	if err != nil {
		return nil, name + ": " + err.Error()
	}
	return b, ""
}

// PreviewExtPage reads and checks a built page folder. The error is only for a folder that cannot be read at all; a
// folder with something wrong in it is a preview with Problems.
func PreviewExtPage(src string) (*ExtPagePreview, error) {
	if !filepath.IsAbs(src) {
		return nil, errors.New("dir must be the absolute path of the folder")
	}
	if st, err := os.Stat(src); err != nil || !st.IsDir() {
		return nil, fmt.Errorf("%s is not a folder", src)
	}
	pv := &ExtPagePreview{Problems: []string{}}
	add := func(p string) {
		if p != "" {
			pv.Problems = append(pv.Problems, p)
		}
	}
	var p string
	pv.recordBytes, p = readSourceFile(src, "extension.json", true)
	add(p)
	pv.pageBytes, p = readSourceFile(src, "page.json", true)
	add(p)
	pv.logicBytes, p = readSourceFile(src, "logic.js", false)
	add(p)
	pv.HasLogic = pv.logicBytes != nil

	var rec ExtPageRecord
	if pv.recordBytes != nil {
		dec := json.NewDecoder(bytes.NewReader(pv.recordBytes))
		dec.DisallowUnknownFields() // a typo ("permisions") must not read as "asks for nothing"
		if err := dec.Decode(&rec); err != nil {
			add("extension.json: " + err.Error())
		} else {
			pv.Record = &rec
			if rec.Ext == nil {
				rec.Ext = map[string]extPageEndpoint{}
			}
			if rec.Permissions.Host == nil {
				rec.Permissions.Host = []string{}
			}
			if rec.Permissions.Logic == nil {
				rec.Permissions.Logic = []string{}
			}
			if !extModuleID.MatchString(rec.ID) {
				add("extension.json: id must be lowercase letters, digits, . _ - (at most 64)")
			}
			if len(rec.Name) > 100 || strings.IndexFunc(rec.Name, unicode.IsControl) >= 0 {
				add("extension.json: name is over 100 characters or has control characters")
			}
			logic := ""
			if pv.HasLogic {
				logic = "logic.js"
			}
			e := extPageEntry{ID: rec.ID, Name: rec.Name, Dir: ExtPagesDir + "/" + rec.ID, Page: "page.json", Logic: logic, Pkg: rec.Pkg, Ext: rec.Ext, Permissions: rec.Permissions, Nav: rec.Nav}
			for _, m := range extPageEntryProblems(&e) {
				add("extension.json: " + m)
			}
		}
	}
	if pv.pageBytes != nil {
		var head struct {
			Schema int    `json:"schema"`
			ID     string `json:"id"`
		}
		if err := json.Unmarshal(pv.pageBytes, &head); err != nil {
			add("page.json is not a JSON page: " + err.Error())
		} else {
			pv.Page = json.RawMessage(pv.pageBytes)
			if head.Schema != 1 {
				add("page.json is not a schema 1 page")
			}
			if pv.Record != nil && head.ID != pv.Record.ID {
				add(fmt.Sprintf("page.json says its id is %q, extension.json is for %q", head.ID, pv.Record.ID))
			}
		}
	}
	if len(pv.Problems) == 0 {
		pv.OK = true
		h := sha256.New()
		for _, b := range [][]byte{pv.recordBytes, pv.pageBytes, pv.logicBytes} {
			fmt.Fprintf(h, "%d:", len(b))
			h.Write(b)
		}
		pv.Digest = hex.EncodeToString(h.Sum(nil))
	}
	return pv, nil
}

// writeRawTop writes the list file from its top-level keys, atomically.
func writeRawTop(root string, top map[string]json.RawMessage) error {
	out, err := json.MarshalIndent(top, "", "  ")
	if err != nil {
		return err
	}
	file := filepath.Join(root, ExtModulesFile)
	tmp := file + ".tmp"
	if err := os.WriteFile(tmp, append(out, '\n'), 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, file)
}

// readRawPages returns the list file's top-level keys and its "pages" entries as they are written.
func readRawPages(root string) (map[string]json.RawMessage, []json.RawMessage, error) {
	top, _, err := readRawList(root)
	if err != nil {
		return nil, nil, err
	}
	var pages []json.RawMessage
	if raw, ok := top["pages"]; ok {
		if err := json.Unmarshal(raw, &pages); err != nil {
			return nil, nil, fmt.Errorf("%s: pages is not a list: %w", ExtModulesFile, err)
		}
	}
	return top, pages, nil
}

func setRawPages(top map[string]json.RawMessage, pages []json.RawMessage) error {
	if pages == nil {
		pages = []json.RawMessage{}
	}
	raw, err := json.Marshal(pages)
	if err != nil {
		return err
	}
	top["pages"] = raw
	return nil
}

// InstallExtPage installs the folder if it still is what `digest` (from PreviewExtPage) says. A page with the same id
// is replaced.
func InstallExtPage(root, src, digest string) (ExtPageInfo, error) {
	pv, err := PreviewExtPage(src)
	if err != nil {
		return ExtPageInfo{}, err
	}
	if !pv.OK {
		return ExtPageInfo{}, errors.New("the folder has problems: " + strings.Join(pv.Problems, "; "))
	}
	if digest == "" || digest != pv.Digest {
		return ExtPageInfo{}, errors.New("the folder is not what was checked (it changed, or the check was not made): check it again")
	}
	id := pv.Record.ID
	logic := ""
	if pv.HasLogic {
		logic = "logic.js"
	}
	entry := extPageEntry{ID: id, Name: pv.Record.Name, Dir: ExtPagesDir + "/" + id, Page: "page.json", Logic: logic, Pkg: pv.Record.Pkg, Ext: pv.Record.Ext, Permissions: pv.Record.Permissions, Nav: pv.Record.Nav}

	extPagesListMu.Lock()
	defer extPagesListMu.Unlock()
	base := filepath.Join(root, ExtPagesDir)
	if err := os.MkdirAll(base, 0o755); err != nil {
		return ExtPageInfo{}, err
	}
	tmp, err := os.MkdirTemp(base, ".tmp-"+id+"-")
	if err != nil {
		return ExtPageInfo{}, err
	}
	defer os.RemoveAll(tmp) // nothing left behind on a failure; after the rename there is nothing to remove
	if err := os.WriteFile(filepath.Join(tmp, "page.json"), pv.pageBytes, 0o644); err != nil {
		return ExtPageInfo{}, err
	}
	if pv.HasLogic {
		if err := os.WriteFile(filepath.Join(tmp, "logic.js"), pv.logicBytes, 0o644); err != nil {
			return ExtPageInfo{}, err
		}
	}
	top, pages, err := readRawPages(root)
	if err != nil {
		return ExtPageInfo{}, err
	}
	raw, err := json.Marshal(entry)
	if err != nil {
		return ExtPageInfo{}, err
	}
	replaced := false
	for i, p := range pages {
		if rawID(p) == id {
			pages[i], replaced = raw, true
		}
	}
	if !replaced {
		pages = append(pages, raw)
	}
	if err := setRawPages(top, pages); err != nil {
		return ExtPageInfo{}, err
	}
	dst := filepath.Join(base, id)
	if err := os.RemoveAll(dst); err != nil {
		return ExtPageInfo{}, err
	}
	if err := os.Rename(tmp, dst); err != nil {
		return ExtPageInfo{}, err
	}
	if err := writeRawTop(root, top); err != nil {
		os.RemoveAll(dst) // the page is not listed, so its files would only be litter
		return ExtPageInfo{}, err
	}
	return extPageInfo(&extPages{root: root}, &entry), nil
}

func extPageInfo(p *extPages, e *extPageEntry) ExtPageInfo {
	info := ExtPageInfo{ID: e.ID, Name: e.Name, Pkg: e.Pkg, Dir: e.Dir, Ext: e.Ext, Permissions: e.Permissions, HasLogic: e.Logic != "", Nav: e.Nav, Bundled: e.Bundled, Problem: p.problem(e)}
	if info.Ext == nil {
		info.Ext = map[string]extPageEndpoint{}
	}
	if info.Permissions.Host == nil {
		info.Permissions.Host = []string{}
	}
	if info.Permissions.Logic == nil {
		info.Permissions.Logic = []string{}
	}
	return info
}

// ListExtPages lists every entry of "pages", each with why it is not served when it is not.
func ListExtPages(root string) ([]ExtPageInfo, error) {
	_, pages, err := readRawPages(root)
	if err != nil {
		return nil, err
	}
	p := &extPages{root: root}
	out := []ExtPageInfo{}
	for _, raw := range pages {
		var e extPageEntry
		if err := json.Unmarshal(raw, &e); err != nil {
			out = append(out, ExtPageInfo{ID: rawID(raw), Problem: "the entry is not readable: " + err.Error()})
			continue
		}
		out = append(out, extPageInfo(p, &e))
	}
	// the pages installed extensions carry (one with an id the list already has is hidden by it, as it is when served)
	have := map[string]bool{}
	for _, i := range out {
		have[i.ID] = true
	}
	for _, e := range p.bundled() {
		if !have[e.ID] {
			out = append(out, extPageInfo(p, &e))
		}
	}
	return out, nil
}

// RemoveExtPage unlists the page and deletes its folder, when the folder is the one InstallExtPage made
// (extensions-pages/<id>); an entry that points somewhere else is only unlisted. It reports whether the id was listed.
func RemoveExtPage(root, id string) (bool, error) {
	extPagesListMu.Lock()
	defer extPagesListMu.Unlock()
	top, pages, err := readRawPages(root)
	if err != nil {
		return false, err
	}
	var found bool
	var dir string
	kept := make([]json.RawMessage, 0, len(pages))
	for _, raw := range pages {
		if rawID(raw) == id {
			found = true
			var e extPageEntry
			_ = json.Unmarshal(raw, &e)
			dir = e.Dir
			continue
		}
		kept = append(kept, raw)
	}
	if !found {
		return false, nil
	}
	if err := setRawPages(top, kept); err != nil {
		return true, err
	}
	if err := writeRawTop(root, top); err != nil {
		return true, err
	}
	if extModuleID.MatchString(id) && path.Clean(strings.ReplaceAll(dir, "\\", "/")) == ExtPagesDir+"/"+id {
		if err := os.RemoveAll(filepath.Join(root, ExtPagesDir, id)); err != nil {
			return true, err
		}
	}
	return true, nil
}
