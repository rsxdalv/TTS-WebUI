package launcher

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
	"github.com/rsxdalv/TTS-WebUI/core/internal/version"
)

func testBundle(t *testing.T, commit, page string) []byte {
	t.Helper()
	var b bytes.Buffer
	zw := zip.NewWriter(&b)
	for name, body := range map[string]string{
		"frontend/out/index.html":     page,
		"installer_scripts/README.md": "x",
		"engine-repos/README.md":      "x",
		"archive.json":                `{"commit":"` + commit + `"}`,
	} {
		w, err := zw.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		_, _ = w.Write([]byte(body))
	}
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

func unpack(t *testing.T, dir string, payload []byte) {
	t.Helper()
	root, err := paths.New(dir)
	if err != nil {
		t.Fatal(err)
	}
	var opts []Option
	if payload != nil {
		opts = append(opts, WithBundle(payload))
	}
	l := &Launcher{root: root, opts: buildOptions(opts)}
	if err := l.UnpackBundle(context.Background()); err != nil {
		t.Fatal(err)
	}
}

func page(dir string) string {
	b, _ := os.ReadFile(filepath.Join(dir, "frontend", "out", "index.html"))
	return string(b)
}

func TestUnpackBundle(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "new")
	unpack(t, dir, testBundle(t, "aaa", "first"))
	if got := page(dir); got != "first" {
		t.Fatalf("first run: page = %q", got)
	}

	// The same build again leaves the files alone.
	index := filepath.Join(dir, "frontend", "out", "index.html")
	if err := os.WriteFile(index, []byte("edited"), 0o644); err != nil {
		t.Fatal(err)
	}
	unpack(t, dir, testBundle(t, "aaa", "first"))
	if got := page(dir); got != "edited" {
		t.Fatalf("same commit: page = %q, want it untouched", got)
	}

	// `remove-engines` deletes engine-repos/; the next start brings it back.
	if err := os.RemoveAll(filepath.Join(dir, "engine-repos")); err != nil {
		t.Fatal(err)
	}
	unpack(t, dir, testBundle(t, "aaa", "first"))
	if _, err := os.Stat(filepath.Join(dir, "engine-repos", "README.md")); err != nil {
		t.Fatalf("engine-repos did not come back: %v", err)
	}

	// A new build replaces them and keeps the user's files.
	config := filepath.Join(dir, "config.json")
	if err := os.WriteFile(config, []byte("{}"), 0o644); err != nil {
		t.Fatal(err)
	}
	unpack(t, dir, testBundle(t, "bbb", "second"))
	if got := page(dir); got != "second" {
		t.Fatalf("new commit: page = %q", got)
	}
	if _, err := os.Stat(config); err != nil {
		t.Fatalf("config.json is gone: %v", err)
	}
}

func TestUnpackBundleLeavesAClone(t *testing.T) {
	dir := t.TempDir()
	if err := os.Mkdir(filepath.Join(dir, ".git"), 0o755); err != nil {
		t.Fatal(err)
	}
	unpack(t, dir, testBundle(t, "aaa", "first"))
	if got := page(dir); got != "" {
		t.Fatalf("wrote into a git clone: %q", got)
	}
}

func TestPlainBuildUnpacksNothing(t *testing.T) {
	dir := t.TempDir()
	unpack(t, dir, nil)
	if entries, _ := os.ReadDir(dir); len(entries) != 0 {
		t.Fatalf("a plain build wrote %d entries", len(entries))
	}
}

func TestNewerVersion(t *testing.T) {
	for _, c := range []struct {
		a, b string
		want bool
	}{
		{"3.1.0", "3.0.0", true}, {"3.0.10", "3.0.9", true}, {"4.0.0", "3.9.9", true},
		{"3.0.0", "3.0.0", false}, {"2.9.0", "3.0.0", false},
		{"3.1.0", "dev", false}, {"main", "3.0.0", false},
	} {
		if got := newerVersion(c.a, c.b); got != c.want {
			t.Errorf("newerVersion(%q, %q) = %v", c.a, c.b, got)
		}
	}
}

func TestReleaseUpdate(t *testing.T) {
	binary := []byte("the new program")
	sum := sha256.Sum256(binary)
	good := hex.EncodeToString(sum[:])

	for _, c := range []struct {
		name, sum string
		winget    bool
		saved     bool
		failed    bool
	}{
		{name: "good download", sum: good, saved: true},
		{name: "wrong checksum", sum: strings.Repeat("0", 64), failed: true},
		{name: "winget install", sum: good, winget: true},
	} {
		t.Run(c.name, func(t *testing.T) {
			var srv *httptest.Server
			srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.URL.Path == "/bin" {
					_, _ = w.Write(binary)
					return
				}
				_, _ = w.Write([]byte(`{"version":"9.0.0","assets":{"` + runtime.GOOS + "-" + runtime.GOARCH +
					`":{"url":"` + srv.URL + `/bin","sha256":"` + c.sum + `"}}}`))
			}))
			defer srv.Close()
			t.Setenv("TTS_UPDATE_URL", srv.URL+"/latest.json")

			exe := filepath.Join(t.TempDir(), "tts-webui")
			oldExe, oldWinget, oldVersion := runningExe, wingetManaged, version.Version
			runningExe = func() string { return exe }
			wingetManaged = func() bool { return c.winget }
			version.Version = "3.0.0"
			defer func() { runningExe, wingetManaged, version.Version = oldExe, oldWinget, oldVersion }()

			l := &Launcher{}
			err := l.runReleaseUpdate(context.Background(), newLog())
			if (err != nil) != c.failed {
				t.Fatalf("err = %v", err)
			}
			got, _ := os.ReadFile(exe + pendingSuffix)
			if c.saved != (string(got) == string(binary)) {
				t.Fatalf("saved binary = %q", got)
			}
			if _, err := os.Stat(exe + pendingSuffix + ".part"); err == nil {
				t.Fatal("the partial download was left behind")
			}
			if l.restartNeeded.Load() != c.saved {
				t.Fatalf("restartNeeded = %v", l.restartNeeded.Load())
			}
		})
	}
}
