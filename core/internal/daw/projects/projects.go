// Package projects stores DAW project documents (unit 1 of the DAW build).
// STUB from wave 0: the signatures are the contract, the bodies are unit 1's.
package projects

import (
	"errors"
	"time"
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
type Store struct{ Dir string }

// NewStore returns a store on the projects folder.
func NewStore(dir string) *Store { return &Store{Dir: dir} }

var errTodo = errors.New("projects: not implemented (unit 1)")

// List returns every project, newest first. A folder without a readable
// project.json is skipped.
func (s *Store) List() ([]Summary, error) { return nil, errTodo }

// Get returns project.json as stored. daw.ErrNotFound when there is none.
func (s *Store) Get(id string) ([]byte, error) { return nil, errTodo }

// Put validates doc (JSON object, "version" 1, "id" equal to id, at most
// daw.MaxProjectBytes, every clip's audioRef passing daw.ValidAudioRef) and
// writes it atomically (temp file, rename), creating the folder. It returns the
// new summary.
func (s *Store) Put(id string, doc []byte) (Summary, error) { return Summary{}, errTodo }

// Delete removes the project folder with its audio. daw.ErrNotFound when none.
func (s *Store) Delete(id string) error { return errTodo }
