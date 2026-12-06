package media

import (
	"bytes"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/daw"
)

func TestSaveAndOpen(t *testing.T) {
	dir := t.TempDir()
	lib := NewLibrary(dir)
	saved, err := lib.Save("my-song", "My Take (1).WAV", strings.NewReader("RIFFdata"))
	if err != nil {
		t.Fatal(err)
	}
	if !daw.ValidAudioRef(saved.Ref) || !strings.HasSuffix(saved.Ref, "-my-take-1.wav") {
		t.Fatalf("ref %q", saved.Ref)
	}
	if saved.Name != "My Take (1).WAV" || saved.Size != 8 {
		t.Fatalf("saved %+v", saved)
	}
	f, fi, err := lib.Open("my-song", saved.Ref)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	got, _ := io.ReadAll(f)
	if string(got) != "RIFFdata" || fi.Size() != 8 {
		t.Fatalf("content %q size %d", got, fi.Size())
	}
	// no temp file is left behind
	entries, _ := os.ReadDir(filepath.Join(dir, "my-song", daw.AudioDir))
	if len(entries) != 1 {
		t.Fatalf("%d entries", len(entries))
	}
}

func TestSaveRefsDiffer(t *testing.T) {
	lib := NewLibrary(t.TempDir())
	a, _ := lib.Save("p", "a.wav", strings.NewReader("x"))
	b, _ := lib.Save("p", "a.wav", strings.NewReader("y"))
	if a.Ref == "" || a.Ref == b.Ref {
		t.Fatalf("%q %q", a.Ref, b.Ref)
	}
}

func TestSaveRefusals(t *testing.T) {
	lib := NewLibrary(t.TempDir())
	cases := []struct{ project, name string }{
		{"../x", "a.wav"},  // bad project id
		{"Upper", "a.wav"}, // bad project id
		{"p", "a.txt"},     // type not allowed
		{"p", "a"},         // no extension
		{"p", ".wav"},      // no stem
		{"p", "con.wav"},   // Windows device
		{"p", "COM1.mp3"},  // Windows device
		{"p", "a\x00.wav"}, // control character
		{"p", "a\n.wav"},   // control character
		{"p", ""},          // empty
	}
	for _, c := range cases {
		if _, err := lib.Save(c.project, c.name, strings.NewReader("x")); !errors.Is(err, daw.ErrInvalid) {
			t.Errorf("Save(%q,%q) = %v, want ErrInvalid", c.project, c.name, err)
		}
	}
	if _, err := lib.Save("p", "empty.wav", strings.NewReader("")); !errors.Is(err, daw.ErrInvalid) {
		t.Errorf("empty body = %v, want ErrInvalid", err)
	}
	// nothing was left in the project folder by the refusals
	entries, _ := os.ReadDir(filepath.Join(lib.ProjectsDir, "p", daw.AudioDir))
	if len(entries) != 0 {
		t.Fatalf("%d leftovers", len(entries))
	}
}

func TestSavePathsStayInside(t *testing.T) {
	dir := t.TempDir()
	lib := NewLibrary(dir)
	for _, name := range []string{"../../evil.wav", `..\..\evil.wav`, "/etc/passwd.wav", `C:\Windows\evil.wav`} {
		s, err := lib.Save("p", name, strings.NewReader("x"))
		if err != nil {
			t.Fatalf("%q: %v", name, err)
		}
		if strings.ContainsAny(s.Ref, `/\`) || !strings.HasSuffix(s.Ref, ".wav") {
			t.Fatalf("%q -> %q", name, s.Ref)
		}
		if _, err := os.Stat(filepath.Join(dir, "p", daw.AudioDir, s.Ref)); err != nil {
			t.Fatalf("%q: %v", name, err)
		}
	}
	if _, err := os.Stat(filepath.Join(dir, "evil.wav")); err == nil {
		t.Fatal("a file escaped the audio folder")
	}
}

func TestSlug(t *testing.T) {
	for in, want := range map[string]string{
		"My Take (1)":           "my-take-1",
		"  --Ünïcode--  ":       "n-code",
		"a..b":                  "a-b",
		"???":                   "audio",
		strings.Repeat("a", 90): strings.Repeat("a", maxSlug),
	} {
		if got := slugOf(in); got != want {
			t.Errorf("slugOf(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestSaveTooLarge(t *testing.T) {
	// A reader that gives one byte more than the limit without holding it.
	old := maxAudioBytes
	maxAudioBytes = 10
	defer func() { maxAudioBytes = old }()
	lib := NewLibrary(t.TempDir())
	if _, err := lib.Save("p", "ok.wav", strings.NewReader("0123456789")); err != nil {
		t.Fatalf("exactly the limit: %v", err)
	}
	_, err := lib.Save("p", "big.wav", strings.NewReader("0123456789A"))
	if !errors.Is(err, daw.ErrTooLarge) {
		t.Fatalf("err = %v, want ErrTooLarge", err)
	}
	entries, _ := os.ReadDir(filepath.Join(lib.ProjectsDir, "p", daw.AudioDir))
	if len(entries) != 1 { // only ok.wav
		t.Fatalf("%d entries", len(entries))
	}
}

func TestOpenRefusals(t *testing.T) {
	dir := t.TempDir()
	lib := NewLibrary(dir)
	if _, _, err := lib.Open("p", "12345678-a.wav"); !errors.Is(err, daw.ErrNotFound) {
		t.Errorf("missing = %v, want ErrNotFound", err)
	}
	for _, ref := range []string{"../project.json", "a.wav", "12345678-..wav", `12345678-a\b.wav`, ""} {
		if _, _, err := lib.Open("p", ref); !errors.Is(err, daw.ErrInvalid) {
			t.Errorf("Open(%q) = %v, want ErrInvalid", ref, err)
		}
	}
	if _, _, err := lib.Open("../p", "12345678-a.wav"); !errors.Is(err, daw.ErrInvalid) {
		t.Errorf("bad project = %v, want ErrInvalid", err)
	}
	// a folder under a valid name is not served
	if err := os.MkdirAll(filepath.Join(dir, "p", daw.AudioDir, "12345678-dir.wav"), 0o755); err != nil {
		t.Fatal(err)
	}
	if _, _, err := lib.Open("p", "12345678-dir.wav"); !errors.Is(err, daw.ErrNotFound) {
		t.Errorf("folder = %v, want ErrNotFound", err)
	}
}

func TestSaveKeepsBytesExactly(t *testing.T) {
	lib := NewLibrary(t.TempDir())
	body := bytes.Repeat([]byte{0, 1, 2, 255}, 100000)
	s, err := lib.Save("p", "x.flac", bytes.NewReader(body))
	if err != nil || s.Size != int64(len(body)) {
		t.Fatalf("%+v %v", s, err)
	}
	f, _, _ := lib.Open("p", s.Ref)
	defer f.Close()
	got, _ := io.ReadAll(f)
	if !bytes.Equal(got, body) {
		t.Fatal("content changed")
	}
}
