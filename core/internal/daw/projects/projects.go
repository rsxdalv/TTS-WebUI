// Package projects stores DAW project documents (unit 1 of the DAW build).
//
// A project is data/daw/projects/<id>/project.json plus an audio/ folder next
// to it. The document is kept as the browser sent it; the store only checks the
// few fields it relies on (see Put) and reads the rest for the list.
package projects

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/daw"
)

// Summary is one row of the project list.
type Summary struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	UpdatedAt time.Time `json:"updatedAt"`
	Tracks    int       `json:"tracks"`
	// Duration is the end of the last clip, in seconds.
	Duration float64 `json:"duration"`
}

// Store keeps projects in Dir (daw.ProjectsDir(root)).
type Store struct {
	Dir string
	mu  sync.Mutex // one writer at a time; reads see whole files because writes rename
}

// NewStore returns a store on the projects folder.
func NewStore(dir string) *Store { return &Store{Dir: dir} }

// docShape is the part of a project document the store reads.
type docShape struct {
	Version int    `json:"version"`
	ID      string `json:"id"`
	Name    string `json:"name"`
	Tracks  []struct {
		Clips []struct {
			AudioRef string  `json:"audioRef"`
			Start    float64 `json:"start"`
			Duration float64 `json:"duration"`
		} `json:"clips"`
	} `json:"tracks"`
}

// parse decodes the fields the store uses and checks the document.
func parse(doc []byte) (docShape, error) {
	var d docShape
	if len(bytes.TrimSpace(doc)) == 0 || bytes.TrimSpace(doc)[0] != '{' {
		return d, fmt.Errorf("%w: the document is not a JSON object", daw.ErrInvalid)
	}
	if err := json.Unmarshal(doc, &d); err != nil {
		return d, fmt.Errorf("%w: %v", daw.ErrInvalid, err)
	}
	return d, nil
}

func summarize(id string, d docShape, updated time.Time) Summary {
	end := 0.0
	for _, t := range d.Tracks {
		for _, c := range t.Clips {
			if e := c.Start + c.Duration; e > end {
				end = e
			}
		}
	}
	return Summary{ID: id, Name: d.Name, UpdatedAt: updated, Tracks: len(d.Tracks), Duration: end}
}

// List returns every project, newest first. A folder without a readable
// project.json is skipped.
func (s *Store) List() ([]Summary, error) {
	entries, err := os.ReadDir(s.Dir)
	if err != nil {
		if errors.Is(err, fs.ErrNotExist) {
			return []Summary{}, nil
		}
		return nil, err
	}
	out := []Summary{}
	for _, e := range entries {
		id := e.Name()
		if !e.IsDir() || !daw.ValidProjectID(id) {
			continue
		}
		file := filepath.Join(s.Dir, id, daw.ProjectFile)
		info, err := os.Stat(file)
		if err != nil || !info.Mode().IsRegular() || info.Size() > daw.MaxProjectBytes {
			continue
		}
		raw, err := os.ReadFile(file)
		if err != nil {
			continue
		}
		d, err := parse(raw)
		if err != nil {
			continue
		}
		out = append(out, summarize(id, d, info.ModTime().UTC()))
	}
	sort.SliceStable(out, func(i, j int) bool {
		if !out[i].UpdatedAt.Equal(out[j].UpdatedAt) {
			return out[i].UpdatedAt.After(out[j].UpdatedAt)
		}
		return out[i].ID < out[j].ID
	})
	return out, nil
}

// Get returns project.json as stored. daw.ErrNotFound when there is none.
func (s *Store) Get(id string) ([]byte, error) {
	dir, err := daw.ProjectDir(s.Dir, id)
	if err != nil {
		return nil, err
	}
	file := filepath.Join(dir, daw.ProjectFile)
	info, err := os.Stat(file)
	if err != nil || !info.Mode().IsRegular() {
		return nil, fmt.Errorf("%w: project %q", daw.ErrNotFound, id)
	}
	if info.Size() > daw.MaxProjectBytes {
		return nil, fmt.Errorf("%w: project %q", daw.ErrTooLarge, id)
	}
	raw, err := os.ReadFile(file)
	if err != nil {
		if errors.Is(err, fs.ErrNotExist) {
			return nil, fmt.Errorf("%w: project %q", daw.ErrNotFound, id)
		}
		return nil, err
	}
	return raw, nil
}

// Put validates doc (JSON object, "version" 1, "id" equal to id, at most
// daw.MaxProjectBytes, every clip's audioRef passing daw.ValidAudioRef) and
// writes it atomically (temp file, rename), creating the folder. It returns the
// new summary.
func (s *Store) Put(id string, doc []byte) (Summary, error) {
	dir, err := daw.ProjectDir(s.Dir, id)
	if err != nil {
		return Summary{}, err
	}
	if len(doc) > daw.MaxProjectBytes {
		return Summary{}, fmt.Errorf("%w: document is %d bytes", daw.ErrTooLarge, len(doc))
	}
	d, err := parse(doc)
	if err != nil {
		return Summary{}, err
	}
	if d.Version != 1 {
		return Summary{}, fmt.Errorf("%w: version %d is not 1", daw.ErrInvalid, d.Version)
	}
	if d.ID != id {
		return Summary{}, fmt.Errorf("%w: document id %q is not %q", daw.ErrInvalid, d.ID, id)
	}
	for _, t := range d.Tracks {
		for _, c := range t.Clips {
			if !daw.ValidAudioRef(c.AudioRef) {
				return Summary{}, fmt.Errorf("%w: audioRef %q", daw.ErrInvalid, c.AudioRef)
			}
		}
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return Summary{}, err
	}
	tmp, err := os.CreateTemp(dir, ".project-*.tmp")
	if err != nil {
		return Summary{}, err
	}
	tmpName := tmp.Name()
	cleanup := func() { _ = os.Remove(tmpName) }
	if _, err := tmp.Write(doc); err != nil {
		_ = tmp.Close()
		cleanup()
		return Summary{}, err
	}
	if err := tmp.Sync(); err != nil {
		_ = tmp.Close()
		cleanup()
		return Summary{}, err
	}
	if err := tmp.Close(); err != nil {
		cleanup()
		return Summary{}, err
	}
	file := filepath.Join(dir, daw.ProjectFile)
	if err := os.Rename(tmpName, file); err != nil {
		cleanup()
		return Summary{}, err
	}
	updated := time.Now().UTC()
	if info, err := os.Stat(file); err == nil {
		updated = info.ModTime().UTC()
	}
	return summarize(id, d, updated), nil
}

// Delete removes the project folder with its audio. daw.ErrNotFound when none.
func (s *Store) Delete(id string) error {
	dir, err := daw.ProjectDir(s.Dir, id)
	if err != nil {
		return err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	info, err := os.Lstat(dir)
	if err != nil {
		if errors.Is(err, fs.ErrNotExist) {
			return fmt.Errorf("%w: project %q", daw.ErrNotFound, id)
		}
		return err
	}
	if !info.IsDir() {
		return fmt.Errorf("%w: project %q", daw.ErrNotFound, id)
	}
	// The folder was named by a validated id inside Dir; a link at that name is
	// removed as a link, never followed.
	if !strings.HasPrefix(filepath.Clean(dir), filepath.Clean(s.Dir)) {
		return fmt.Errorf("%w: project %q", daw.ErrInvalid, id)
	}
	return os.RemoveAll(dir)
}
