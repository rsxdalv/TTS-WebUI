package react_ui_backend

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

func getFolders(t *testing.T, h http.Handler, remote, query string) (int, foldersAnswer, string) {
	t.Helper()
	r := httptest.NewRequest("GET", "/api/go-data/folders"+query, nil)
	r.RemoteAddr = remote
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	var a foldersAnswer
	_ = json.Unmarshal(w.Body.Bytes(), &a)
	return w.Code, a, w.Body.String()
}

func TestFoldersListsOnlyFolders(t *testing.T) {
	root := t.TempDir()
	for _, d := range []string{"beta", "Alpha", ".hidden", "gamma/inner"} {
		if err := os.MkdirAll(filepath.Join(root, d), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.WriteFile(filepath.Join(root, "file.txt"), []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	h := newFolders(func() []folderEntry { return []folderEntry{{Name: "/", Path: "/"}} })
	q := "?path=" + url.QueryEscape(root)

	code, a, body := getFolders(t, h, "127.0.0.1:5555", q)
	if code != 200 {
		t.Fatalf("code %d: %s", code, body)
	}
	var names []string
	for _, d := range a.Dirs {
		names = append(names, d.Name)
	}
	if got := strings.Join(names, ","); got != "Alpha,beta,gamma" {
		t.Errorf("folders = %q, want Alpha,beta,gamma (no file, no hidden, any case sorted together)", got)
	}
	if a.Path != filepath.Clean(root) || a.Parent != filepath.Dir(root) {
		t.Errorf("path %q parent %q", a.Path, a.Parent)
	}
	if strings.Contains(body, "file.txt") {
		t.Error("a file name leaked into the answer")
	}

	_, a, _ = getFolders(t, h, "[::1]:5555", q+"&hidden=1")
	found := false
	for _, d := range a.Dirs {
		found = found || d.Name == ".hidden"
	}
	if !found {
		t.Error("hidden=1 should list .hidden")
	}
}

func TestFoldersOnlyForThisComputer(t *testing.T) {
	h := newFolders(listFolderRoots)
	for _, remote := range []string{"192.168.1.20:4000", "203.0.113.9:1", "not-an-address", ""} {
		if code, _, body := getFolders(t, h, remote, "?path="+url.QueryEscape(os.TempDir())); code != http.StatusForbidden {
			t.Errorf("remote %q: code %d, want 403: %s", remote, code, body)
		}
	}
}

func TestFoldersRefusesWhatIsNotAFolder(t *testing.T) {
	root := t.TempDir()
	file := filepath.Join(root, "f.txt")
	if err := os.WriteFile(file, []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	h := newFolders(listFolderRoots)
	for name, tc := range map[string]struct {
		path string
		want int
	}{
		"missing":  {filepath.Join(root, "nope"), http.StatusNotFound},
		"file":     {file, http.StatusBadRequest},
		"relative": {"models/hf", http.StatusBadRequest},
		"nul":      {root + "\x00", http.StatusBadRequest},
		"long":     {strings.Repeat("a", 5000), http.StatusBadRequest},
	} {
		code, _, body := getFolders(t, h, "127.0.0.1:1", "?path="+url.QueryEscape(tc.path))
		if code != tc.want {
			t.Errorf("%s: code %d, want %d: %s", name, code, tc.want, body)
		}
		if !strings.Contains(body, `"error"`) {
			t.Errorf("%s: no error message: %s", name, body)
		}
	}
}

func TestFoldersWithoutPathStartsAtHomeOrARoot(t *testing.T) {
	h := newFolders(listFolderRoots)
	code, a, body := getFolders(t, h, "127.0.0.1:1", "")
	if code != 200 || a.Path == "" || len(a.Roots) == 0 {
		t.Fatalf("code %d path %q roots %v: %s", code, a.Path, a.Roots, body)
	}
}

func TestFoldersAtARootHasNoParent(t *testing.T) {
	root := listFolderRoots()
	if len(root) == 0 {
		t.Skip("no roots")
	}
	h := newFolders(listFolderRoots)
	code, a, body := getFolders(t, h, "127.0.0.1:1", "?path="+url.QueryEscape(root[0].Path))
	if code != 200 {
		t.Skipf("root not readable here: %d %s", code, body)
	}
	if a.Parent != "" {
		t.Errorf("parent of a root = %q, want empty", a.Parent)
	}
}

func TestWindowsDriveLetterAloneIsItsRoot(t *testing.T) {
	if runtime.GOOS != "windows" {
		t.Skip("windows only")
	}
	got, ok := cleanFolderPath("C:")
	if !ok || got != `C:\` {
		t.Errorf("cleanFolderPath(C:) = %q, %v", got, ok)
	}
}

func TestFoldersIsARegisteredClaim(t *testing.T) {
	found := false
	for _, n := range ClaimNames() {
		found = found || n == "go-folders"
	}
	if !found {
		t.Fatal("go-folders is not a registered claim")
	}
}

func TestFoldersNearestOpensTheClosestExistingFolder(t *testing.T) {
	root := t.TempDir()
	if err := os.MkdirAll(filepath.Join(root, "a", "keep"), 0o755); err != nil {
		t.Fatal(err)
	}
	missing := filepath.Join(root, "a", "b", "c")
	h := newFolders(listFolderRoots)

	if code, _, _ := getFolders(t, h, "127.0.0.1:1", "?path="+url.QueryEscape(missing)); code != http.StatusNotFound {
		t.Errorf("without nearest: code %d, want 404", code)
	}
	code, a, body := getFolders(t, h, "127.0.0.1:1", "?nearest=1&path="+url.QueryEscape(missing))
	if code != 200 {
		t.Fatalf("code %d: %s", code, body)
	}
	if a.Path != filepath.Join(root, "a") || !a.Fallback || a.Requested != missing {
		t.Errorf("path %q fallback %v requested %q", a.Path, a.Fallback, a.Requested)
	}

	_, a, _ = getFolders(t, h, "127.0.0.1:1", "?nearest=1&path="+url.QueryEscape(filepath.Join(root, "a")))
	if a.Fallback || a.Requested != "" {
		t.Errorf("an existing folder is not a fallback: %+v", a)
	}

	file := filepath.Join(root, "a", "f.txt")
	if err := os.WriteFile(file, []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	_, a, _ = getFolders(t, h, "127.0.0.1:1", "?nearest=1&path="+url.QueryEscape(file))
	if a.Path != filepath.Join(root, "a") || !a.Fallback {
		t.Errorf("a file opens the folder it is in: path %q fallback %v", a.Path, a.Fallback)
	}
}

func TestFoldersTildeIsTheHomeFolder(t *testing.T) {
	home := t.TempDir()
	if err := os.MkdirAll(filepath.Join(home, ".cache", "torch"), 0o755); err != nil {
		t.Fatal(err)
	}
	t.Setenv("HOME", home)
	t.Setenv("USERPROFILE", home)
	h := newFolders(listFolderRoots)
	for query, want := range map[string]string{
		"?path=" + url.QueryEscape("~"):                            home,
		"?path=" + url.QueryEscape("~/.cache/torch"):               filepath.Join(home, ".cache", "torch"),
		"?nearest=1&path=" + url.QueryEscape("~/.cache/nowhere/x"): filepath.Join(home, ".cache"),
	} {
		code, a, body := getFolders(t, h, "127.0.0.1:1", query)
		if code != 200 || a.Path != want {
			t.Errorf("%s: code %d path %q, want %q: %s", query, code, a.Path, want, body)
		}
	}
}
