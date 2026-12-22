package launcher

import (
	"archive/zip"
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

func writeZip(t *testing.T, path string, names []string) {
	t.Helper()
	f, err := os.Create(path)
	if err != nil {
		t.Fatal(err)
	}
	zw := zip.NewWriter(f)
	for _, n := range names {
		w, err := zw.Create(n)
		if err != nil {
			t.Fatal(err)
		}
		if n[len(n)-1] != '/' {
			_, _ = w.Write([]byte("x"))
		}
	}
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	f.Close()
}

func exists(p string) bool { _, err := os.Stat(p); return err == nil }

// Shaped like the real release asset: no wrapper folder, .git/ first.
func TestExtractZip_NoWrapper_RealAssetLayout(t *testing.T) {
	dir := t.TempDir()
	zp := filepath.Join(dir, "a.zip")
	writeZip(t, zp, []string{".git/", ".git/HEAD", ".git/config", "installer_scripts/", "installer_scripts/.gitignore", "README.md"})
	dest := filepath.Join(dir, "out")
	if err := extractZip(context.Background(), zp, dest, newLog()); err != nil {
		t.Fatal(err)
	}
	for _, p := range []string{".git/HEAD", ".git/config", "installer_scripts/.gitignore", "README.md"} {
		if !exists(filepath.Join(dest, filepath.FromSlash(p))) {
			t.Errorf("missing %s", p)
		}
	}
	if exists(filepath.Join(dest, "HEAD")) {
		t.Error(".git contents leaked into root")
	}
}

func TestExtractZip_NoWrapper_ManyTopLevelFolders(t *testing.T) {
	dir := t.TempDir()
	zp := filepath.Join(dir, "a.zip")
	writeZip(t, zp, []string{".git/HEAD", "installer_scripts/x.js"})
	dest := filepath.Join(dir, "out")
	if err := extractZip(context.Background(), zp, dest, newLog()); err != nil {
		t.Fatal(err)
	}
	if !exists(filepath.Join(dest, ".git", "HEAD")) || !exists(filepath.Join(dest, "installer_scripts", "x.js")) {
		t.Error("layout not preserved")
	}
}

func TestExtractZip_SingleWrapperStripped(t *testing.T) {
	dir := t.TempDir()
	zp := filepath.Join(dir, "a.zip")
	writeZip(t, zp, []string{"wrap/", "wrap/installer_scripts/", "wrap/installer_scripts/x.js", "wrap/README.md"})
	dest := filepath.Join(dir, "out")
	if err := extractZip(context.Background(), zp, dest, newLog()); err != nil {
		t.Fatal(err)
	}
	if !exists(filepath.Join(dest, "installer_scripts", "x.js")) || exists(filepath.Join(dest, "wrap")) {
		t.Error("wrapper not stripped")
	}
}

func TestDownloadAndExtract_IntoRootRemovesZip(t *testing.T) {
	src := t.TempDir()
	zp := filepath.Join(src, "r.zip")
	writeZip(t, zp, []string{".git/HEAD", "installer_scripts/x.js"})
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.ServeFile(w, r, zp)
	}))
	defer srv.Close()
	dest := filepath.Join(t.TempDir(), "root")
	if err := downloadAndExtract(context.Background(), srv.URL, dest, newLog()); err != nil {
		t.Fatal(err)
	}
	if !exists(filepath.Join(dest, "installer_scripts", "x.js")) {
		t.Error("not extracted into dest")
	}
	if exists(filepath.Join(dest, "release.zip")) {
		t.Error("release.zip not removed")
	}
}

// archive.json names the commit the files belong to, so it is written after every
// other file: an extraction that fails half way must not leave the new commit over old files.
func TestExtractZip_ArchiveMarkerIsWrittenLast(t *testing.T) {
	dir := t.TempDir()
	zp := filepath.Join(dir, "a.zip")
	writeZip(t, zp, []string{"archive.json", "README.md", "../escape.txt", "later.txt"})
	dest := filepath.Join(dir, "out")
	if err := extractZip(context.Background(), zp, dest, newLog()); err == nil {
		t.Fatal("the zip-slip entry was accepted")
	}
	if exists(filepath.Join(dest, "archive.json")) {
		t.Error("archive.json was written before the extraction failed")
	}
	if !exists(filepath.Join(dest, "README.md")) {
		t.Error("the entries before the bad one should be extracted")
	}
	// A complete extraction writes it.
	good := filepath.Join(dir, "b.zip")
	writeZip(t, good, []string{"archive.json", "README.md"})
	if err := extractZip(context.Background(), good, dest, newLog()); err != nil {
		t.Fatal(err)
	}
	if !exists(filepath.Join(dest, "archive.json")) {
		t.Error("archive.json missing after a complete extraction")
	}
}

// A download that ends early (the connection drops) leaves no half archive in the install folder.
func TestDownloadAndExtract_CutDownloadLeavesNoZip(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Length", "1000000")
		_, _ = w.Write([]byte("PK-not-the-whole-file"))
		// Returning with less than Content-Length makes the server drop the connection.
	}))
	defer srv.Close()
	dest := filepath.Join(t.TempDir(), "root")
	if err := downloadAndExtract(context.Background(), srv.URL, dest, newLog()); err == nil {
		t.Fatal("a cut download was accepted")
	}
	if exists(filepath.Join(dest, "release.zip")) {
		t.Error("release.zip left behind")
	}
}

// A destination that is not written as filepath.Clean writes it (a trailing
// separator, forward slashes on Windows, a "..") is extracted into, and the
// zip-slip guard still refuses what leaves it.
func TestExtractZip_UncleanedDestination(t *testing.T) {
	for name, dest := range map[string]func(dir string) string{
		"trailing slash":  func(dir string) string { return dir + "/" },
		"forward slashes": func(dir string) string { return filepath.ToSlash(dir) },
		"dot segments":    func(dir string) string { return dir + "/./sub/.." },
	} {
		t.Run(name, func(t *testing.T) {
			dir := t.TempDir()
			out := filepath.Join(dir, "out")
			good := filepath.Join(dir, "good.zip")
			writeZip(t, good, []string{"a/b.txt", "c.txt"})
			if err := extractZip(context.Background(), good, dest(out), newLog()); err != nil {
				t.Fatal(err)
			}
			if !exists(filepath.Join(out, "a", "b.txt")) || !exists(filepath.Join(out, "c.txt")) {
				t.Error("the files were not extracted")
			}
			bad := filepath.Join(dir, "bad.zip")
			writeZip(t, bad, []string{"ok.txt", "../out-evil/x.txt"})
			if err := extractZip(context.Background(), bad, dest(out), newLog()); err == nil {
				t.Error("an entry outside the destination was accepted")
			}
			if exists(filepath.Join(dir, "out-evil")) {
				t.Error("something was written outside the destination")
			}
		})
	}
}

// The zip-slip guard alone, so a drive root ("/" elsewhere) is covered without
// writing there.
func TestZipTarget(t *testing.T) {
	root := filepath.VolumeName(t.TempDir()) + string(os.PathSeparator)
	dest := filepath.Join(root, "apps", "tts")
	slashRoot, err := filepath.Abs(filepath.ToSlash(root))
	if err != nil {
		t.Fatal(err)
	}
	cases := []struct {
		dest, name string
		ok         bool
	}{
		{root, "a.txt", true},
		{root, "a/b.txt", true},
		{slashRoot, "a/b.txt", true},
		{root, "../a.txt", true}, // nothing is above a root
		{dest, "a/b.txt", true},
		{dest, "..a/b.txt", true},
		{dest, "./", true},
		{dest, "..", false},
		{dest, "../x", false},
		{dest, "a/../../x", false},
		{dest, "../tts-evil/x", false},
	}
	if runtime.GOOS == "windows" {
		cases = append(cases, struct {
			dest, name string
			ok         bool
		}{dest, `..\x`, false})
	}
	for _, c := range cases {
		target, ok := zipTarget(c.dest, c.name)
		if ok != c.ok {
			t.Errorf("zipTarget(%q, %q) = %q, %v; want %v", c.dest, c.name, target, ok, c.ok)
		}
	}
}
