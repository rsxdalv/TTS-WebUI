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

func TestTortoiseOpenVoicesIsAnsweredByGoAndDoesNotStartTheEngine(t *testing.T) {
	if pkg, owned := engineOwners["tortoise_open_voices"]; owned {
		t.Fatalf("tortoise_open_voices is owned by %s: opening a folder would start its engine", pkg)
	}
	opened := stubOpener(t)
	root := t.TempDir()
	front := gradioFront(t, root)

	status, body, _ := post(t, front+"/api/gradio/tortoise_open_voices", "", "")
	want := filepath.Join(root, "voices", "tortoise")
	if status != 200 || len(*opened) != 1 || (*opened)[0] != want {
		t.Fatalf("status %d body %s opened %v, want [%s]", status, body, *opened, want)
	}
	if st, err := os.Stat(want); err != nil || !st.IsDir() {
		t.Fatalf("the folder was not made: %v", err)
	}
}

func TestOpenRootFolderIsRefusedOffThisComputer(t *testing.T) {
	opened := stubOpener(t)
	root := t.TempDir()
	open := openRootFolder("voices", "tortoise")
	for _, host := range []string{"192.168.1.20:7770", "example.test", "10.0.0.5"} {
		c := &gradioCall{route: &gradioRoute{root: root}, selfHost: host}
		if _, err := open(c, nil); err == nil {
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
		if _, err := open(c, nil); err != nil {
			t.Fatalf("host %q: %v", host, err)
		}
	}
	if len(*opened) != 3 {
		t.Fatalf("opened %v, want 3", *opened)
	}
}

func TestTortoiseOpenVoicesNeverOpensAFolderForAForeignHost(t *testing.T) {
	opened := stubOpener(t)
	front := gradioFront(t, t.TempDir())
	req, _ := http.NewRequest("POST", front+"/api/gradio/tortoise_open_voices", strings.NewReader(""))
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
