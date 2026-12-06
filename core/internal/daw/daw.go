// Package daw holds what the DAW's Go packages share: the data layout, the
// name checks and the errors. It is a contract file of the DAW build (wave 0);
// the units that build projects, media, history and routes only import it.
//
// Layout, under the install root:
//
//	data/daw/projects/<id>/project.json      the project document, as the browser sends it
//	data/daw/projects/<id>/audio/<ref>       its audio files
//	outputs/<YYYY-MM-DD_HH-MM-SS>__daw__<slug>/<same name>.wav and .json
//	                                         a mix exported to History
package daw

import (
	"errors"
	"fmt"
	"path/filepath"
	"regexp"
	"strings"
)

const (
	// ProjectFile is the document inside a project folder.
	ProjectFile = "project.json"
	// AudioDir is the audio folder inside a project folder.
	AudioDir = "audio"
	// MaxProjectBytes is the largest project.json accepted.
	MaxProjectBytes = 8 << 20
	// MaxAudioBytes is the largest audio upload or exported mix accepted.
	MaxAudioBytes = 512 << 20
)

var (
	// ErrNotFound: no such project or audio file.
	ErrNotFound = errors.New("daw: not found")
	// ErrInvalid: a bad name, a bad document or a file type that is not allowed.
	ErrInvalid = errors.New("daw: invalid")
	// ErrTooLarge: over MaxProjectBytes or MaxAudioBytes.
	ErrTooLarge = errors.New("daw: too large")
)

var (
	projectIDRe = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,63}$`)
	// A ref is made by the server: 8 hex digits, a slug, an allowed extension.
	audioRefRe = regexp.MustCompile(`^[0-9a-f]{8}-[a-z0-9._-]{0,100}\.(wav|mp3|ogg|flac|m4a|opus|webm)$`)
)

// ValidProjectID reports whether id is a project id: lower-case letters,
// digits and "-", at most 64 characters, not starting with "-".
// Windows device names (con, nul, com1 ...) are refused too: a folder of that
// name is the device on Windows, and the data folder travels between systems.
func ValidProjectID(id string) bool { return projectIDRe.MatchString(id) && !deviceName(id) }

// deviceName reports a Windows reserved device name; id is already lower case.
func deviceName(id string) bool {
	switch id {
	case "con", "prn", "aux", "nul":
		return true
	}
	return len(id) == 4 && (strings.HasPrefix(id, "com") || strings.HasPrefix(id, "lpt")) &&
		id[3] >= '0' && id[3] <= '9'
}

// ValidAudioRef reports whether ref has the shape the server gives audio files.
func ValidAudioRef(ref string) bool {
	return audioRefRe.MatchString(ref) && !strings.Contains(ref, "..")
}

// ProjectsDir is <root>/data/daw/projects.
func ProjectsDir(root string) string { return filepath.Join(root, "data", "daw", "projects") }

// OutputsDir is <root>/outputs, the History folder.
func OutputsDir(root string) string { return filepath.Join(root, "outputs") }

// ProjectDir is <projectsDir>/<id>, or an ErrInvalid error for a bad id.
func ProjectDir(projectsDir, id string) (string, error) {
	if !ValidProjectID(id) {
		return "", fmt.Errorf("%w: project id %q", ErrInvalid, id)
	}
	return filepath.Join(projectsDir, id), nil
}
