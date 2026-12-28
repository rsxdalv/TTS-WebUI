package share

import (
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

func TestStateDirPerSystem(t *testing.T) {
	profile := t.TempDir()
	home := func() (string, error) { return profile, nil }
	root := filepath.Join(t.TempDir(), "TTS-WebUI")

	got, err := stateDirFor("linux", root, home)
	if err != nil || got != filepath.Join(root, "data", "qurl") {
		t.Errorf("linux: %q, %v", got, err)
	}

	win, err := stateDirFor("windows", root, home)
	if err != nil {
		t.Fatal(err)
	}
	if filepath.Dir(win) != profile || !strings.HasPrefix(filepath.Base(win), ".tts-webui-qurl-") {
		t.Errorf("windows: %q is not directly under the profile %q", win, profile)
	}
	if same, _ := stateDirFor("windows", strings.ToUpper(root), home); same != win {
		t.Errorf("the same install in another case: %q and %q", same, win)
	}
	if other, _ := stateDirFor("windows", root+"-2", home); other == win {
		t.Errorf("two installs share %q", win)
	}
}

func TestStartLeavesTheStateFolderToQURL(t *testing.T) {
	profile := t.TempDir()
	t.Setenv("HOME", profile)
	t.Setenv("USERPROFILE", profile)
	m, log := fakeManager(t, "ok")
	root := m.root
	if err := m.Start(); err != nil {
		t.Fatal(err)
	}
	waitFor(t, m, On)
	m.Stop()

	want, err := stateDirFor(runtime.GOOS, root, os.UserHomeDir)
	if err != nil {
		t.Fatal(err)
	}
	b, _ := os.ReadFile(log)
	if !strings.Contains(string(b), "state="+want+"\n") {
		t.Errorf("qurl was not given the state folder %q:\n%s", want, b)
	}
	for _, dir := range []string{want, filepath.Join(root, "data", "qurl")} {
		if _, err := os.Lstat(dir); !os.IsNotExist(err) {
			t.Errorf("the app made %q (%v)", dir, err)
		}
	}
}

func TestRetireStateDir(t *testing.T) {
	empty := filepath.Join(t.TempDir(), "qurl")
	if err := os.Mkdir(empty, 0o700); err != nil {
		t.Fatal(err)
	}
	retireStateDir(empty)
	if _, err := os.Lstat(empty); !os.IsNotExist(err) {
		t.Errorf("an empty folder was left: %v", err)
	}

	used := t.TempDir()
	key := filepath.Join(used, "agent_state.json")
	if err := os.WriteFile(key, []byte("{}"), 0o600); err != nil {
		t.Fatal(err)
	}
	retireStateDir(used)
	if _, err := os.Stat(key); err != nil {
		t.Errorf("an identity was deleted: %v", err)
	}
}
