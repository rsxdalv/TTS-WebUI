package espeak

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
)

var wheel = map[string]string{
	"espeakng_loader/__init__.py":              "not wanted",
	"espeakng_loader/espeak-ng.dll":            "dll",
	"espeakng_loader/espeak-ng-data/en_dict":   "dict",
	"espeakng_loader/espeak-ng-data/voices/af": "voice",
	"espeakng_loader-0.2.4.dist-info/METADATA": "not wanted",
}

// component serves the files as the wheel, through a Download that only counts and checks.
func component(t *testing.T, files map[string]string) (Component, *int) {
	t.Helper()
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	for name, body := range files {
		w, err := zw.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		w.Write([]byte(body))
	}
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	s := sha256.Sum256(buf.Bytes())
	root, err := paths.New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	downloads := 0
	return Component{Root: root, GOOS: "windows", GOARCH: "amd64",
		Archive: &Archive{URL: "https://example.invalid/e.whl", SHA256: hex.EncodeToString(s[:]), Size: int64(buf.Len())},
		Download: func(_ context.Context, _ *http.Client, _, _, dest string, _ func(int64, int64)) error {
			downloads++
			return os.WriteFile(dest, buf.Bytes(), 0o644)
		}}, &downloads
}

func quiet(string) {}

func TestEnsureKeepsOnlyWhatIsNeededAndDownloadsOnce(t *testing.T) {
	c, downloads := component(t, wheel)
	if c.Installed() || c.Env() != nil {
		t.Fatal("installed before Ensure")
	}
	for i := 0; i < 2; i++ {
		if err := c.Ensure(context.Background(), quiet); err != nil {
			t.Fatal(err)
		}
	}
	if *downloads != 1 || !c.Installed() {
		t.Errorf("downloads = %d, installed = %v", *downloads, c.Installed())
	}
	for _, f := range []string{"espeak-ng.dll", "espeak-ng-data/en_dict", "espeak-ng-data/voices/af", "platform.json"} {
		if _, err := os.Stat(filepath.Join(c.Dir(), filepath.FromSlash(f))); err != nil {
			t.Errorf("%s: %v", f, err)
		}
	}
	for _, f := range []string{"__init__.py", "download.zip", "espeakng_loader"} {
		if _, err := os.Stat(filepath.Join(c.Dir(), f)); !errors.Is(err, os.ErrNotExist) {
			t.Errorf("%s was left behind", f)
		}
	}
	env := c.Env()
	if len(env) != 2 || env[0] != "ESPEAK_DATA_PATH="+c.Dir() || !strings.HasPrefix(env[1], "PATH="+c.Dir()+string(os.PathListSeparator)) {
		t.Errorf("env = %v", env)
	}
}

func TestEnsureDoesNothingWithoutAPinnedBuild(t *testing.T) {
	c, downloads := component(t, wheel)
	c.Archive, c.GOOS = nil, "linux"
	if err := c.Ensure(context.Background(), quiet); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(c.Dir()); *downloads != 0 || !errors.Is(err, os.ErrNotExist) || c.Env() != nil {
		t.Errorf("downloads = %d, stat = %v", *downloads, err)
	}
}

func TestEnsureRefusesAWheelThatIsNotWhatWasAsked(t *testing.T) {
	for name, files := range map[string]map[string]string{
		"no data folder": {"espeakng_loader/espeak-ng.dll": "dll"},
		"a way out":      {"espeakng_loader/espeak-ng.dll": "dll", "espeakng_loader/espeak-ng-data/../../evil": "x"},
	} {
		c, _ := component(t, files)
		if err := c.Ensure(context.Background(), quiet); err == nil || c.Installed() {
			t.Errorf("%s: err = %v, installed = %v", name, err, c.Installed())
		}
		if _, err := os.Stat(filepath.Join(c.Root.Dir(), "platforms", "evil")); err == nil {
			t.Errorf("%s: wrote outside the folder", name)
		}
	}
}

func TestAFailedDownloadIsNotInstalled(t *testing.T) {
	c, _ := component(t, wheel)
	c.Download = func(context.Context, *http.Client, string, string, string, func(int64, int64)) error {
		return errors.New("checksum mismatch")
	}
	if err := c.Ensure(context.Background(), quiet); err == nil || c.Installed() {
		t.Errorf("err = %v, installed = %v", err, c.Installed())
	}
}

func TestThePinsAreChecksummedHTTPS(t *testing.T) {
	sha64 := regexp.MustCompile(`^[0-9a-f]{64}$`)
	for k, a := range pins {
		if !sha64.MatchString(a.SHA256) || !strings.HasPrefix(a.URL, "https://") || a.Size == 0 {
			t.Errorf("%s: %+v", k, a)
		}
	}
}
