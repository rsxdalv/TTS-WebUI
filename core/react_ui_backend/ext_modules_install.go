package react_ui_backend

// Installing and removing add-on modules (EXTENSION-MODULES.md): the step that
// turns a built add-on folder into an entry of <root>/extensions.frontend.json
// and a copy under <root>/extensions-ui/<id>/.
//
// An add-on folder is what `vite build` with the add-on preset leaves: the entry
// module, an optional style.css, their assets, and addon.build.json
//
//	{"id":"hello","name":"Hello add-on","host_api":1,"build":"b3bf6363","entry":"index.js"}
//
// Only files of the kinds a module is served as are copied (see
// extModuleFileTypes); a symlink in the folder is refused, so an add-on cannot
// pull in a file from somewhere else. The functions here do not decide who may
// call them: the routes (ext_modules_manage.go) are privileged.

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"strings"
)

// AddOnBuildFile is the record the build leaves next to the add-on's entry module.
const AddOnBuildFile = "addon.build.json"

// AddOnsDir is where the installed add-ons live, under the install root.
const AddOnsDir = "extensions-ui"

// maxAddOnBytes bounds what one add-on may copy in.
const maxAddOnBytes = 64 << 20

type addOnBuild struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	HostAPI int    `json:"host_api"`
	Build   string `json:"build"`
	Entry   string `json:"entry"`
}

// AddOnInfo is one line of the list, valid or not.
type AddOnInfo struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Dir     string `json:"dir"`
	Entry   string `json:"entry"`
	HostAPI int    `json:"host_api"`
	Build   string `json:"build"`
	// Problem says why the app does not serve this entry; empty when it does.
	Problem string `json:"problem,omitempty"`
}

// readRawList reads the list file as its top-level keys, so a write keeps keys
// and entries this code does not know. A missing file is an empty list.
func readRawList(root string) (map[string]json.RawMessage, []json.RawMessage, error) {
	top := map[string]json.RawMessage{}
	data, err := os.ReadFile(filepath.Join(root, ExtModulesFile))
	if errors.Is(err, fs.ErrNotExist) {
		return top, nil, nil
	}
	if err != nil {
		return nil, nil, err
	}
	if err := json.Unmarshal(data, &top); err != nil {
		return nil, nil, fmt.Errorf("%s is not valid JSON: %w", ExtModulesFile, err)
	}
	var modules []json.RawMessage
	if raw, ok := top["modules"]; ok {
		if err := json.Unmarshal(raw, &modules); err != nil {
			return nil, nil, fmt.Errorf("%s: modules is not a list: %w", ExtModulesFile, err)
		}
	}
	return top, modules, nil
}

func writeRawList(root string, top map[string]json.RawMessage, modules []json.RawMessage) error {
	if modules == nil {
		modules = []json.RawMessage{}
	}
	raw, err := json.Marshal(modules)
	if err != nil {
		return err
	}
	top["modules"] = raw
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

func rawID(m json.RawMessage) string {
	var e struct {
		ID string `json:"id"`
	}
	_ = json.Unmarshal(m, &e)
	return e.ID
}

// ListAddOns lists every entry of the list file, with why an unusable one is not served.
func ListAddOns(root string) ([]AddOnInfo, error) {
	_, modules, err := readRawList(root)
	if err != nil {
		return nil, err
	}
	usable := map[string]bool{}
	for _, e := range (&extModules{root: root}).read() {
		usable[e.ID] = true
	}
	out := []AddOnInfo{}
	for _, m := range modules {
		var e extModuleEntry
		if json.Unmarshal(m, &e) != nil {
			continue
		}
		info := AddOnInfo{ID: e.ID, Name: e.Name, Dir: e.Dir, Entry: e.Entry, HostAPI: e.HostAPI, Build: e.Build}
		if info.Name == "" {
			info.Name = info.ID
		}
		if !usable[e.ID] {
			info.Problem = "not served: a bad id, a folder outside the install root, a missing entry file or a repeated id"
		}
		out = append(out, info)
	}
	return out, nil
}

// InstallAddOn copies the add-on folder src into <root>/extensions-ui/<id>/ and
// lists it, replacing an add-on of the same id. It returns the list entry.
func InstallAddOn(root, src string) (AddOnInfo, error) {
	var zero AddOnInfo
	data, err := os.ReadFile(filepath.Join(src, AddOnBuildFile))
	if err != nil {
		return zero, fmt.Errorf("%s has no %s: it is not a built add-on", src, AddOnBuildFile)
	}
	var b addOnBuild
	if err := json.Unmarshal(data, &b); err != nil {
		return zero, fmt.Errorf("%s is not valid JSON: %w", AddOnBuildFile, err)
	}
	if !extModuleID.MatchString(b.ID) {
		return zero, fmt.Errorf("%s: %q is not a usable id (lowercase letters, digits, . _ -)", AddOnBuildFile, b.ID)
	}
	ext := strings.ToLower(path.Ext(b.Entry))
	if !validModuleFile(b.Entry) || (ext != ".js" && ext != ".mjs") {
		return zero, fmt.Errorf("%s: entry %q is not a module file inside the folder", AddOnBuildFile, b.Entry)
	}
	if b.HostAPI < 1 {
		return zero, fmt.Errorf("%s: host_api is missing", AddOnBuildFile)
	}

	base := filepath.Join(root, AddOnsDir)
	dest := filepath.Join(base, b.ID)
	tmp := filepath.Join(base, ".install-"+b.ID)
	if absSrc, err := filepath.Abs(src); err == nil {
		if rel, err := filepath.Rel(base, absSrc); err == nil && !strings.HasPrefix(rel, "..") {
			return zero, errors.New("the folder is already inside the installed add-ons")
		}
	}
	if err := os.MkdirAll(base, 0o755); err != nil {
		return zero, err
	}
	_ = os.RemoveAll(tmp)
	if err := copyAddOnFiles(src, tmp); err != nil {
		_ = os.RemoveAll(tmp)
		return zero, err
	}
	if st, err := os.Stat(filepath.Join(tmp, filepath.FromSlash(b.Entry))); err != nil || !st.Mode().IsRegular() {
		_ = os.RemoveAll(tmp)
		return zero, fmt.Errorf("the entry module %q is not in the folder", b.Entry)
	}
	if err := os.RemoveAll(dest); err != nil {
		_ = os.RemoveAll(tmp)
		return zero, err
	}
	if err := os.Rename(tmp, dest); err != nil {
		_ = os.RemoveAll(tmp)
		return zero, err
	}

	entry := map[string]any{
		"id": b.ID, "name": firstNonEmpty(b.Name, b.ID), "dir": AddOnsDir + "/" + b.ID,
		"entry": b.Entry, "host_api": b.HostAPI, "build": b.Build,
	}
	if st, err := os.Stat(filepath.Join(dest, "style.css")); err == nil && st.Mode().IsRegular() {
		entry["css"] = []string{"style.css"}
	}
	raw, err := json.Marshal(entry)
	if err != nil {
		return zero, err
	}
	top, modules, err := readRawList(root)
	if err != nil {
		return zero, err
	}
	kept := make([]json.RawMessage, 0, len(modules)+1)
	for _, m := range modules {
		if rawID(m) != b.ID {
			kept = append(kept, m)
		}
	}
	if err := writeRawList(root, top, append(kept, raw)); err != nil {
		return zero, err
	}
	return AddOnInfo{ID: b.ID, Name: firstNonEmpty(b.Name, b.ID), Dir: AddOnsDir + "/" + b.ID, Entry: b.Entry, HostAPI: b.HostAPI, Build: b.Build}, nil
}

// RemoveAddOn takes the add-on off the list and deletes its folder, when the
// folder is the one InstallAddOn made (extensions-ui/<id>); an entry that points
// somewhere else is only unlisted, its files are not touched. It reports whether
// the id was listed.
func RemoveAddOn(root, id string) (bool, error) {
	top, modules, err := readRawList(root)
	if err != nil {
		return false, err
	}
	var found bool
	var dir string
	kept := make([]json.RawMessage, 0, len(modules))
	for _, m := range modules {
		if rawID(m) == id {
			found = true
			var e extModuleEntry
			_ = json.Unmarshal(m, &e)
			dir = e.Dir
			continue
		}
		kept = append(kept, m)
	}
	if !found {
		return false, nil
	}
	if err := writeRawList(root, top, kept); err != nil {
		return true, err
	}
	if extModuleID.MatchString(id) && path.Clean(strings.ReplaceAll(dir, "\\", "/")) == AddOnsDir+"/"+id {
		if err := os.RemoveAll(filepath.Join(root, AddOnsDir, id)); err != nil {
			return true, err
		}
	}
	return true, nil
}

func firstNonEmpty(a, b string) string {
	if a != "" {
		return a
	}
	return b
}

// copyAddOnFiles copies the files of src that a module is served as into dst. A
// symlink anywhere in src is an error; hidden files and folders and other kinds
// of file (sources, notes) are left behind.
func copyAddOnFiles(src, dst string) error {
	var total int64
	return filepath.WalkDir(src, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		rel, err := filepath.Rel(src, p)
		if err != nil {
			return err
		}
		if rel == "." {
			return os.MkdirAll(dst, 0o755)
		}
		if d.Type()&fs.ModeSymlink != 0 {
			return fmt.Errorf("%s is a symlink; an add-on folder must not contain any", rel)
		}
		if d.IsDir() {
			if strings.HasPrefix(d.Name(), ".") {
				return fs.SkipDir
			}
			return os.MkdirAll(filepath.Join(dst, rel), 0o755)
		}
		if strings.HasPrefix(d.Name(), ".") || !d.Type().IsRegular() {
			return nil
		}
		if _, ok := extModuleFileTypes[strings.ToLower(path.Ext(d.Name()))]; !ok {
			return nil
		}
		info, err := d.Info()
		if err != nil {
			return err
		}
		if total += info.Size(); total > maxAddOnBytes {
			return fmt.Errorf("the add-on is larger than %d MB", maxAddOnBytes>>20)
		}
		return copyFile(p, filepath.Join(dst, rel))
	})
}

func copyFile(from, to string) error {
	in, err := os.Open(from)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.OpenFile(to, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o644)
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, in); err != nil {
		out.Close()
		return err
	}
	return out.Close()
}
