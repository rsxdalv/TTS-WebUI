package react_ui_backend

import (
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

func stubOpener(t *testing.T) *[]string {
	t.Helper()
	var opened []string
	was := openInFileManager
	openInFileManager = func(dir string) error { opened = append(opened, dir); return nil }
	t.Cleanup(func() { openInFileManager = was })
	return &opened
}

func TestSubPathUnderRefusesAnythingThatCouldLeaveTheRoot(t *testing.T) {
	root := t.TempDir()
	bad := []string{
		"", "..", "../x", "a/../../x", "a/..", "a/../b", "./a", "a/./b", ".",
		`..\x`, `a\..\..\x`, "a/b/..", ".. ", ".. /x", "...", "a/.../b", "a./b", "a /b", "voices/tortoise.",
		"/etc", "/", `\x`, `\\server\share`, "//server/share",
		"C:/x", `C:\x`, "C:", "a:b", "voices/tortoise:stream",
		"a//b", "a/b//", "a\x00b", "a\nb", strings.Repeat("a/", 600),
	}
	for _, sub := range bad {
		if got, err := subPathUnder(root, sub); err == nil {
			t.Errorf("%q: want a refusal, got %s", sub, got)
		}
	}
	good := map[string]string{
		"voices/tortoise":      filepath.Join(root, "voices", "tortoise"),
		`voices\tortoise`:      filepath.Join(root, "voices", "tortoise"),
		"data/models/tortoise": filepath.Join(root, "data", "models", "tortoise"),
		"voices/tortoise/":     filepath.Join(root, "voices", "tortoise"),
		"voices":               filepath.Join(root, "voices"),
		"my folder/v1.2":       filepath.Join(root, "my folder", "v1.2"),
		// Not decoded here: a folder that is really named "%2e%2e", not a traversal.
		"%2e%2e/x": filepath.Join(root, "%2e%2e", "x"),
	}
	for sub, want := range good {
		got, err := subPathUnder(root, sub)
		if err != nil || got != want {
			t.Errorf("%q: got %q, %v; want %q", sub, got, err, want)
		}
		if rel, err := filepath.Rel(root, got); err != nil || strings.HasPrefix(rel, "..") {
			t.Errorf("%q: %q is not below the root", sub, got)
		}
	}
}

func TestOpenFolderOpensAndMakesAFolderBelowTheRootWithoutAnEngine(t *testing.T) {
	for _, name := range []string{"open_folder", "tortoise_open_voices", "tortoise_open_models"} {
		if pkg, owned := engineOwners[name]; owned {
			t.Fatalf("%s is owned by %s: opening a folder would start its engine", name, pkg)
		}
	}
	opened := stubOpener(t)
	root := t.TempDir()
	front := gradioFront(t, root)

	for _, sub := range []string{"voices/tortoise", "data/models/tortoise"} {
		status, body, _ := post(t, front+"/api/gradio/open_folder", "", `{"path":"`+sub+`"}`)
		want := filepath.Join(root, filepath.FromSlash(sub))
		if status != 200 || len(*opened) == 0 || (*opened)[len(*opened)-1] != want {
			t.Fatalf("%s: status %d body %s opened %v", sub, status, body, *opened)
		}
		if st, err := os.Stat(want); err != nil || !st.IsDir() {
			t.Fatalf("%s: the folder was not made: %v", sub, err)
		}
	}
	if len(*opened) != 2 {
		t.Fatalf("opened %v", *opened)
	}
}

func TestOpenFolderRefusesATraversalAndOpensNothing(t *testing.T) {
	opened := stubOpener(t)
	parent := t.TempDir()
	root := filepath.Join(parent, "install")
	if err := os.Mkdir(root, 0o755); err != nil {
		t.Fatal(err)
	}
	front := gradioFront(t, root)
	for _, body := range []string{
		`{"path":"../outside"}`, `{"path":"voices/../../outside"}`, `{"path":"..\\outside"}`,
		`{"path":"/outside"}`, `{"path":"C:\\Windows"}`, `{"path":""}`, `{"path":7}`, `{"path":null}`, `{}`, `{"dir":"voices"}`,
	} {
		if status, _, _ := post(t, front+"/api/gradio/open_folder", "", body); status != http.StatusInternalServerError {
			t.Errorf("%s: status %d, want 500", body, status)
		}
	}
	if len(*opened) != 0 {
		t.Fatalf("opened %v", *opened)
	}
	if _, err := os.Stat(filepath.Join(parent, "outside")); err == nil {
		t.Fatal("a folder was made outside the install folder")
	}
}

func TestOpenFolderIsRefusedOffThisComputer(t *testing.T) {
	opened := stubOpener(t)
	root := t.TempDir()
	for _, host := range []string{"192.168.1.20:7770", "example.test", "10.0.0.5"} {
		c := &gradioCall{route: &gradioRoute{root: root}, selfHost: host}
		if _, err := openFolder(c, obj("path", "voices/tortoise")); err == nil {
			t.Fatalf("host %q: want an error", host)
		}
	}
	if len(*opened) != 0 {
		t.Fatalf("opened %v for a request from off this computer", *opened)
	}
	if _, err := os.Stat(filepath.Join(root, "voices")); err == nil {
		t.Fatal("a folder was made for a request from off this computer")
	}
	for _, host := range []string{"127.0.0.1:7770", "localhost:7770", "[::1]:7770"} {
		c := &gradioCall{route: &gradioRoute{root: root}, selfHost: host}
		if _, err := openFolder(c, obj("path", "voices/tortoise")); err != nil {
			t.Fatalf("host %q: %v", host, err)
		}
	}
	if len(*opened) != 3 {
		t.Fatalf("opened %v, want 3", *opened)
	}
}

func TestOpenFolderNeverOpensAFolderForAForeignHostThroughTheFrontDoor(t *testing.T) {
	opened := stubOpener(t)
	front := gradioFront(t, t.TempDir())
	req, _ := http.NewRequest("POST", front+"/api/gradio/open_folder", strings.NewReader(`{"path":"voices"}`))
	req.Host = "192.168.1.20:" + strconv.Itoa(testPort)
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode < 400 || len(*opened) != 0 {
		t.Fatalf("status %d, opened %v", resp.StatusCode, *opened)
	}
}
