package history

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/daw"
)

func fakeWAV(n int) []byte {
	b := append([]byte("RIFF\x00\x00\x00\x00WAVE"), bytes.Repeat([]byte{7}, n)...)
	return b
}

var at = time.Date(2026, 12, 6, 5, 30, 1, 123456000, time.UTC)

func TestSlug(t *testing.T) {
	cases := map[string]string{
		"My Song":                  "My_Song",
		"  --a/b\\c..  ":           "a_b_c",
		"":                         "untitled",
		"日本語":                      "untitled",
		"abcdefghij klmnopqrstuvw": "abcdefghij_klmnopqrs",
		"a_":                       "a",
	}
	for in, want := range cases {
		if got := Slug(in); got != want {
			t.Errorf("Slug(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestDirName(t *testing.T) {
	if got, want := DirName(at, "my_song"), "2026-12-06_05-30-01__daw__my_song"; got != want {
		t.Fatalf("DirName = %q, want %q", got, want)
	}
}

func TestWriteEntry(t *testing.T) {
	out := t.TempDir()
	wav := fakeWAV(1000)
	saved, err := Write(out, at, Entry{Name: "My Song", ProjectID: "my-song", Duration: 12.5, SampleRate: 48000}, bytes.NewReader(wav))
	if err != nil {
		t.Fatal(err)
	}
	if saved.Dir != "2026-12-06_05-30-01__daw__My_Song" {
		t.Fatalf("dir = %q", saved.Dir)
	}
	got, err := os.ReadFile(filepath.Join(out, saved.Dir, saved.Dir+".wav"))
	if err != nil || !bytes.Equal(got, wav) {
		t.Fatalf("wav not written intact: %v", err)
	}
	raw, err := os.ReadFile(filepath.Join(out, saved.Dir, saved.Dir+".json"))
	if err != nil {
		t.Fatal(err)
	}
	var m map[string]any
	if err := json.Unmarshal(raw, &m); err != nil {
		t.Fatal(err)
	}
	sum := sha256.Sum256(wav)
	want := map[string]any{
		"_version": "0.0.1", "_hash_version": "0.0.2", "text": "My Song", "model_name": "daw",
		"project_id": "my-song", "duration": 12.5, "sample_rate": float64(48000),
		"date": "2026-12-06 05:30:01.123456", "hash": hex.EncodeToString(sum[:]),
	}
	for k, v := range want {
		if m[k] != v {
			t.Errorf("%s = %v, want %v", k, m[k], v)
		}
	}
	// Nothing else is left in outputs/ (the temp folder is gone).
	entries, _ := os.ReadDir(out)
	if len(entries) != 1 {
		t.Fatalf("outputs holds %d entries, want 1", len(entries))
	}
}

func TestWriteNeverReplaces(t *testing.T) {
	out := t.TempDir()
	e := Entry{Name: "x", Duration: 1, SampleRate: 44100}
	first, err := Write(out, at, e, bytes.NewReader(fakeWAV(10)))
	if err != nil {
		t.Fatal(err)
	}
	second, err := Write(out, at, e, bytes.NewReader(fakeWAV(20)))
	if err != nil {
		t.Fatal(err)
	}
	if first.Dir == second.Dir || !strings.HasPrefix(second.Dir, first.Dir) {
		t.Fatalf("clash not suffixed: %q, %q", first.Dir, second.Dir)
	}
	b, _ := os.ReadFile(filepath.Join(out, first.Dir, first.Dir+".wav"))
	if len(b) != 12+10 {
		t.Fatalf("first export was replaced (%d bytes)", len(b))
	}
}

func TestWriteRejects(t *testing.T) {
	out := t.TempDir()
	if _, err := Write(out, at, Entry{Name: "x"}, strings.NewReader("not a wav at all")); !errors.Is(err, daw.ErrInvalid) {
		t.Errorf("non-WAV: %v", err)
	}
	if _, err := Write(out, at, Entry{Name: "x", ProjectID: "../x"}, bytes.NewReader(fakeWAV(5))); !errors.Is(err, daw.ErrInvalid) {
		t.Errorf("bad project id: %v", err)
	}
	if _, err := Write(out, at, Entry{Name: "x", Duration: -1}, bytes.NewReader(fakeWAV(5))); !errors.Is(err, daw.ErrInvalid) {
		t.Errorf("negative duration: %v", err)
	}
	entries, _ := os.ReadDir(out)
	if len(entries) != 0 {
		t.Fatalf("failed exports left %d entries", len(entries))
	}
}
