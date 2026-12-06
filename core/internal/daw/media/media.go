// Package media keeps the audio files of DAW projects (unit 2 of the DAW build).
// STUB from wave 0: the signatures are the contract, the bodies are unit 2's.
package media

import (
	"errors"
	"io"
	"os"
)

// Saved describes a stored audio file.
type Saved struct {
	// Ref is the server-made name (daw.ValidAudioRef) inside the project's audio/.
	Ref string `json:"audioRef"`
	// Name is the original file name the browser sent, for display.
	Name string `json:"name"`
	Size int64  `json:"size"`
}

// Library keeps audio under ProjectsDir/<id>/audio/.
type Library struct{ ProjectsDir string }

// NewLibrary returns a library on the projects folder (daw.ProjectsDir(root)).
func NewLibrary(projectsDir string) *Library { return &Library{ProjectsDir: projectsDir} }

var errTodo = errors.New("media: not implemented (unit 2)")

// Save streams r to a temp file in the project's audio folder (creating the
// project folder if needed), refuses more than daw.MaxAudioBytes
// (daw.ErrTooLarge) and a name whose extension is not wav, mp3, ogg, flac, m4a,
// opus or webm (daw.ErrInvalid), then renames it to a new ref
// "<8 hex>-<slug of the name>.<ext>".
func (l *Library) Save(projectID, filename string, r io.Reader) (Saved, error) {
	return Saved{}, errTodo
}

// Open opens a stored file for reading (the route serves it with Range
// support). daw.ErrNotFound when missing; a ref that fails daw.ValidAudioRef is
// daw.ErrInvalid. The caller closes the file.
func (l *Library) Open(projectID, ref string) (*os.File, os.FileInfo, error) {
	return nil, nil, errTodo
}
