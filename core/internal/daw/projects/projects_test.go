package projects

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/daw"
)

const goodRef = "0a1b2c3d-take-1.wav"

func doc(id, name string) []byte {
	return []byte(`{"version":1,"id":"` + id + `","name":"` + name + `","tracks":[` +
		`{"clips":[{"audioRef":"` + goodRef + `","start":1,"duration":2.5},{"audioRef":"` + goodRef + `","start":0,"duration":1}]},` +
		`{"clips":[{"audioRef":"` + goodRef + `","start":4,"duration":3}]}]}`)
}

func TestPutGetRoundTripAndSummary(t *testing.T) {
	s := NewStore(t.TempDir())
	in := doc("song-1", "Song")
	sum, err := s.Put("song-1", in)
	if err != nil {
		t.Fatal(err)
	}
	if sum.ID != "song-1" || sum.Name != "Song" || sum.Tracks != 2 || sum.Duration != 7 {
		t.Fatalf("summary %+v", sum)
	}
	got, err := s.Get("song-1")
	if err != nil || string(got) != string(in) {
		t.Fatalf("get %q %v", got, err)
	}
	matches, _ := filepath.Glob(filepath.Join(s.Dir, "song-1", ".project-*"))
	if len(matches) != 0 {
		t.Fatalf("temporary files left: %v", matches)
	}
}

func TestPutRejects(t *testing.T) {
	s := NewStore(t.TempDir())
	cases := map[string]struct {
		id  string
		doc string
		err error
	}{
		"bad id":        {"../x", `{"version":1,"id":"../x"}`, daw.ErrInvalid},
		"upper id":      {"Song", `{"version":1,"id":"Song"}`, daw.ErrInvalid},
		"not object":    {"a", `[1]`, daw.ErrInvalid},
		"not json":      {"a", `{`, daw.ErrInvalid},
		"version":       {"a", `{"version":2,"id":"a"}`, daw.ErrInvalid},
		"id mismatch":   {"a", `{"version":1,"id":"b"}`, daw.ErrInvalid},
		"bad audio ref": {"a", `{"version":1,"id":"a","tracks":[{"clips":[{"audioRef":"../../etc/passwd"}]}]}`, daw.ErrInvalid},
		"too large":     {"a", `{"version":1,"id":"a","name":"` + strings.Repeat("x", daw.MaxProjectBytes) + `"}`, daw.ErrTooLarge},
	}
	for name, c := range cases {
		if _, err := s.Put(c.id, []byte(c.doc)); !errors.Is(err, c.err) {
			t.Errorf("%s: got %v, want %v", name, err, c.err)
		}
	}
	if entries, _ := os.ReadDir(s.Dir); len(entries) != 0 {
		t.Fatalf("a refused document left %d entries", len(entries))
	}
}

func TestPutReplacesAtomically(t *testing.T) {
	s := NewStore(t.TempDir())
	if _, err := s.Put("a", doc("a", "One")); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Put("a", doc("a", "Two")); err != nil {
		t.Fatal(err)
	}
	got, _ := s.Get("a")
	if !strings.Contains(string(got), `"Two"`) {
		t.Fatalf("not replaced: %s", got)
	}
	// a refused write keeps the old document
	if _, err := s.Put("a", []byte(`{"version":9,"id":"a"}`)); err == nil {
		t.Fatal("expected an error")
	}
	got, _ = s.Get("a")
	if !strings.Contains(string(got), `"Two"`) {
		t.Fatalf("old document lost: %s", got)
	}
}

func TestGetMissingAndInvalid(t *testing.T) {
	s := NewStore(t.TempDir())
	if _, err := s.Get("nope"); !errors.Is(err, daw.ErrNotFound) {
		t.Fatalf("got %v", err)
	}
	if _, err := s.Get("../x"); !errors.Is(err, daw.ErrInvalid) {
		t.Fatalf("got %v", err)
	}
}

func TestListNewestFirstSkipsBroken(t *testing.T) {
	s := NewStore(t.TempDir())
	if list, err := s.List(); err != nil || len(list) != 0 || list == nil {
		t.Fatalf("empty store: %v %v", list, err)
	}
	for _, id := range []string{"old", "new"} {
		if _, err := s.Put(id, doc(id, id)); err != nil {
			t.Fatal(err)
		}
	}
	past := time.Now().Add(-time.Hour)
	if err := os.Chtimes(filepath.Join(s.Dir, "old", daw.ProjectFile), past, past); err != nil {
		t.Fatal(err)
	}
	// broken: no document, bad JSON, bad folder name, a stray file
	_ = os.MkdirAll(filepath.Join(s.Dir, "empty"), 0o755)
	_ = os.MkdirAll(filepath.Join(s.Dir, "garbage"), 0o755)
	_ = os.WriteFile(filepath.Join(s.Dir, "garbage", daw.ProjectFile), []byte("nope"), 0o644)
	_ = os.MkdirAll(filepath.Join(s.Dir, "Bad Name"), 0o755)
	_ = os.WriteFile(filepath.Join(s.Dir, "stray.txt"), []byte("x"), 0o644)
	list, err := s.List()
	if err != nil {
		t.Fatal(err)
	}
	if len(list) != 2 || list[0].ID != "new" || list[1].ID != "old" {
		t.Fatalf("list %+v", list)
	}
}

func TestDeleteRemovesAudioToo(t *testing.T) {
	s := NewStore(t.TempDir())
	if _, err := s.Put("a", doc("a", "A")); err != nil {
		t.Fatal(err)
	}
	audio := filepath.Join(s.Dir, "a", daw.AudioDir)
	if err := os.MkdirAll(audio, 0o755); err != nil {
		t.Fatal(err)
	}
	_ = os.WriteFile(filepath.Join(audio, goodRef), []byte("RIFF"), 0o644)
	if err := s.Delete("a"); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(s.Dir, "a")); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("folder still there: %v", err)
	}
	if err := s.Delete("a"); !errors.Is(err, daw.ErrNotFound) {
		t.Fatalf("second delete: %v", err)
	}
	if err := s.Delete(".."); !errors.Is(err, daw.ErrInvalid) {
		t.Fatalf("dotdot: %v", err)
	}
}
