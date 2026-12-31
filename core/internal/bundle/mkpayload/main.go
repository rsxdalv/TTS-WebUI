// Command mkpayload makes the zip a release binary embeds. From core/:
//
//	(cd ../frontend && npm install && npm run build:static)
//	go run ./internal/bundle/mkpayload
//	go build -tags bundled ./cmd/tts-webui
//
// It takes the files git tracks, so a developer's outputs, voices or databases
// never end up in a binary, plus the built web pages in frontend/out.
package main

import (
	"archive/zip"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
)

// tracked are the paths an install reads, the same as the installer zip's
// (.github/workflows/update-full-repo-zip.yaml) without the launchers, the macOS
// start script and the README.
//
// extensions.json is the app's own extension list: it says which engines run in
// their own Python environment. Without it every engine asks for a main Python
// env no install has, and none can be installed.
var tracked = []string{
	"LICENSE", "core/THIRD_PARTY_NOTICES.md", "core/third_party/licenses", "extensions.json",
	"frontend/public", "tts_webui", "extensions",
	"installer_scripts", "data", "voices", "collections", "outputs-rvc",
}

const exportDir = "frontend/out"

func main() {
	root := flag.String("root", "..", "repository root")
	out := flag.String("out", "internal/bundle/payload.zip", "zip to write")
	flag.Parse()
	if err := run(*root, *out); err != nil {
		fmt.Fprintln(os.Stderr, "mkpayload:", err)
		os.Exit(1)
	}
}

func git(root string, args ...string) (string, error) {
	cmd := exec.Command("git", append([]string{"-C", root}, args...)...)
	cmd.Stderr = os.Stderr
	b, err := cmd.Output()
	if err != nil {
		return "", fmt.Errorf("git %s: %w", strings.Join(args, " "), err)
	}
	return string(b), nil
}

func run(root, out string) error {
	head, err := git(root, "rev-parse", "HEAD")
	if err != nil {
		return err
	}
	commit := strings.TrimSpace(head)

	// The launcher compares the web pages' commit with the install's and rebuilds
	// them when they differ, which an install cannot do.
	b, err := os.ReadFile(filepath.Join(root, exportDir, "_tts-export.json"))
	if err != nil {
		return fmt.Errorf("the web pages are not built (cd frontend && npm run build:static): %w", err)
	}
	var export struct {
		Commit string `json:"commit"`
	}
	if err := json.Unmarshal(b, &export); err != nil {
		return fmt.Errorf("reading _tts-export.json: %w", err)
	}
	if export.Commit != commit {
		return fmt.Errorf("the web pages were built from %q, not from HEAD %s: build them again", export.Commit, commit)
	}

	var files []string
	for _, p := range tracked {
		list, err := git(root, "ls-files", "-z", "--", p)
		if err != nil {
			return err
		}
		found := strings.FieldsFunc(list, func(r rune) bool { return r == 0 })
		if len(found) == 0 {
			return fmt.Errorf("git tracks nothing under %s", p)
		}
		files = append(files, found...)
	}
	err = filepath.WalkDir(filepath.Join(root, exportDir), func(path string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		rel, err := filepath.Rel(root, path)
		files = append(files, filepath.ToSlash(rel))
		return err
	})
	if err != nil {
		return err
	}

	f, err := os.Create(out)
	if err != nil {
		return err
	}
	defer f.Close()
	zw := zip.NewWriter(f)
	for _, name := range files {
		if err := add(zw, filepath.Join(root, filepath.FromSlash(name)), name); err != nil {
			return fmt.Errorf("adding %s: %w", name, err)
		}
	}
	w, err := zw.Create("archive.json")
	if err != nil {
		return err
	}
	marker := map[string]string{"commit": commit, "built": time.Now().UTC().Format(time.RFC3339)}
	if err := json.NewEncoder(w).Encode(marker); err != nil {
		return err
	}
	if err := zw.Close(); err != nil {
		return err
	}
	fmt.Printf("mkpayload: %d files from %s in %s\n", len(files)+1, commit, out)
	return f.Close()
}

func add(zw *zip.Writer, path, name string) error {
	st, err := os.Stat(path)
	if err != nil {
		return err
	}
	h, err := zip.FileInfoHeader(st)
	if err != nil {
		return err
	}
	h.Name, h.Method = name, zip.Deflate
	w, err := zw.CreateHeader(h)
	if err != nil {
		return err
	}
	in, err := os.Open(path)
	if err != nil {
		return err
	}
	defer in.Close()
	_, err = io.Copy(w, in)
	return err
}
