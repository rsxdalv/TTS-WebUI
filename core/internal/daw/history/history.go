// Package history writes a mixed-down DAW project into History (unit 3 of the
// DAW build). STUB from wave 0: the signatures are the contract.
//
// An entry is outputs/<dir>/<dir>.wav and outputs/<dir>/<dir>.json, with
// <dir> = "YYYY-MM-DD_HH-MM-SS__daw__<slug>". The JSON carries what the other
// History entries carry (look at an existing one and at
// core/react_ui_backend/data_outputs.go: "date" as "YYYY-MM-DD HH:MM:SS.ffffff",
// "_version", "_hash_version", "text" (the project name), "model_name" ("daw"),
// "hash"), plus "project_id" and "duration".
package history

import (
	"errors"
	"io"
	"time"
)

// Entry is the metadata of an exported mix.
type Entry struct {
	// Name is the project name; it becomes "text" and, slugged, part of the folder name.
	Name      string
	ProjectID string
	// Duration in seconds; SampleRate in Hz.
	Duration   float64
	SampleRate int
}

// Saved says where the mix went.
type Saved struct {
	// Dir is the folder name inside outputs/ ("2026-12-06_05-30-00__daw__my_song").
	Dir string `json:"dir"`
}

var errTodo = errors.New("history: not implemented (unit 3)")

// Slug turns a project name into at most 20 characters of [A-Za-z0-9_]
// ("untitled" when nothing is left).
func Slug(name string) string { return "" }

// DirName is the folder name for an export made at now.
func DirName(now time.Time, slug string) string { return "" }

// Write streams the WAV from wav (at most daw.MaxAudioBytes) into
// outputsDir/<dir>/ through a temp file, writes the JSON, and never replaces an
// existing folder (a clash gets a numeric suffix).
func Write(outputsDir string, now time.Time, e Entry, wav io.Reader) (Saved, error) {
	return Saved{}, errTodo
}
