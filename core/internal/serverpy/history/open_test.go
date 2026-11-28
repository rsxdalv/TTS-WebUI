package history

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
)

// Open folder hands the file manager a folder of a collection and nothing else.
func TestOpenFolder(t *testing.T) {
	s, root := newStore(t)
	gen(t, root, "outputs", "a")
	if err := os.MkdirAll(filepath.Join(root, "collections", "mine"), 0o755); err != nil {
		t.Fatal(err)
	}
	var opened []string
	old := openFileManager
	openFileManager = func(dir string) error { opened = append(opened, dir); return nil }
	t.Cleanup(func() { openFileManager = old })

	for _, ok := range []string{"outputs", "outputs/a", `outputs\a`, "collections/mine"} {
		if err := s.OpenFolder(ok); err != nil {
			t.Errorf("%s: %v", ok, err)
		}
	}
	if len(opened) != 4 {
		t.Fatalf("opened %v", opened)
	}
	if want := filepath.Join(root, "outputs", "a"); !sameFile(opened[1], want) {
		t.Errorf("opened %q, want %q", opened[1], want)
	}
	opened = nil
	for rel, kind := range map[string]error{
		"outputs/a/a.wav":   errInvalid,  // a file is never opened
		"outputs/../config": errInvalid,  // leaves the collection
		"collections":       errInvalid,  // needs a name
		"outputs/nosuch":    errNotFound, // not there
		"elsewhere":         errInvalid,  // not a collection
		"":                  errInvalid,
	} {
		if err := s.OpenFolder(rel); !errors.Is(err, kind) {
			t.Errorf("%q: %v, want %v", rel, err, kind)
		}
	}
	if len(opened) != 0 {
		t.Errorf("a refused path reached the opener: %v", opened)
	}
}

func sameFile(a, b string) bool {
	x, err1 := os.Stat(a)
	y, err2 := os.Stat(b)
	return err1 == nil && err2 == nil && os.SameFile(x, y)
}

func TestOpenFolderHTTP(t *testing.T) {
	s, root := newStore(t)
	gen(t, root, "outputs", "a")
	var opened int
	old := openFileManager
	openFileManager = func(string) error { opened++; return nil }
	t.Cleanup(func() { openFileManager = old })
	h := s.Handler()
	if code, _ := call(t, h, "POST", Prefix+"open-folder", `{"directory":"outputs/a"}`, "tok"); code != 200 || opened != 1 {
		t.Errorf("open: %d, opened %d", code, opened)
	}
	if code, _ := call(t, h, "POST", Prefix+"open-folder", `{"directory":"outputs/a/a.wav"}`, "tok"); code != 400 || opened != 1 {
		t.Errorf("file: %d, opened %d", code, opened)
	}
	if code, _ := call(t, h, "POST", Prefix+"open-folder", `{"directory":"outputs/a"}`, "wrong"); code != 403 || opened != 1 {
		t.Errorf("no token: %d, opened %d", code, opened)
	}
	if code, _ := call(t, h, "GET", Prefix+"open-folder", ``, "tok"); code != 405 {
		t.Errorf("GET: %d", code)
	}
}
