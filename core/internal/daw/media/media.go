// Package media keeps the audio files of DAW projects (unit 2 of the DAW build).
//
// A file is stored under data/daw/projects/<id>/audio/ with a name the server
// makes (daw.ValidAudioRef), so nothing the browser sends reaches a path: the
// original name only survives as display text in Saved.Name. The body is
// streamed to a temporary file in the same folder and renamed at the end, so
// memory stays flat and a failed upload never leaves a half-written file under
// a real name.
package media

import (
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/rsxdalv/TTS-WebUI/core/internal/daw"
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

// tempPrefix names uploads in progress. It starts with "." and so can never be
// a ref.
const tempPrefix = ".upload-"

// maxAudioBytes is daw.MaxAudioBytes; a variable so a test can use a small one.
var maxAudioBytes int64 = daw.MaxAudioBytes

// maxSlug and maxDisplayName bound what a file name contributes.
const (
	maxSlug        = 60
	maxDisplayName = 200
)

var allowedExt = map[string]bool{
	".wav": true, ".mp3": true, ".ogg": true, ".flac": true, ".m4a": true, ".opus": true, ".webm": true,
}

// Save streams r to a temp file in the project's audio folder (creating the
// project folder if needed), refuses more than daw.MaxAudioBytes
// (daw.ErrTooLarge) and a name whose extension is not wav, mp3, ogg, flac, m4a,
// opus or webm (daw.ErrInvalid), then renames it to a new ref
// "<8 hex>-<slug of the name>.<ext>".
func (l *Library) Save(projectID, filename string, r io.Reader) (Saved, error) {
	projectDir, err := daw.ProjectDir(l.ProjectsDir, projectID)
	if err != nil {
		return Saved{}, err
	}
	base, err := baseName(filename)
	if err != nil {
		return Saved{}, err
	}
	ext := strings.ToLower(filepath.Ext(base))
	if !allowedExt[ext] {
		return Saved{}, fmt.Errorf("%w: file type %q", daw.ErrInvalid, ext)
	}
	slug := slugOf(strings.TrimSuffix(base, filepath.Ext(base)))

	audioDir := filepath.Join(projectDir, daw.AudioDir)
	if err := os.MkdirAll(audioDir, 0o755); err != nil {
		return Saved{}, err
	}
	tmp, err := os.CreateTemp(audioDir, tempPrefix+"*")
	if err != nil {
		return Saved{}, err
	}
	tmpName := tmp.Name()
	keep := false
	defer func() {
		if !keep {
			_ = os.Remove(tmpName)
		}
	}()

	// One byte past the limit tells "exactly the limit" from "more".
	n, err := io.Copy(tmp, io.LimitReader(r, maxAudioBytes+1))
	if cerr := tmp.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		return Saved{}, err
	}
	if n > maxAudioBytes {
		return Saved{}, fmt.Errorf("%w: audio over %d bytes", daw.ErrTooLarge, maxAudioBytes)
	}
	if n == 0 {
		return Saved{}, fmt.Errorf("%w: empty file", daw.ErrInvalid)
	}

	for try := 0; try < 8; try++ {
		prefix, err := randomPrefix()
		if err != nil {
			return Saved{}, err
		}
		ref := prefix + "-" + slug + ext
		if !daw.ValidAudioRef(ref) {
			return Saved{}, fmt.Errorf("%w: file name %q", daw.ErrInvalid, filename)
		}
		target := filepath.Join(audioDir, ref)
		if _, err := os.Lstat(target); err == nil {
			continue // a clash of the random prefix: draw again
		}
		if err := os.Rename(tmpName, target); err != nil {
			return Saved{}, err
		}
		keep = true
		return Saved{Ref: ref, Name: displayName(base), Size: n}, nil
	}
	return Saved{}, fmt.Errorf("media: no free name for %q", filename)
}

// Open opens a stored file for reading (the route serves it with Range
// support). daw.ErrNotFound when missing; a ref that fails daw.ValidAudioRef is
// daw.ErrInvalid. The caller closes the file.
func (l *Library) Open(projectID, ref string) (*os.File, os.FileInfo, error) {
	projectDir, err := daw.ProjectDir(l.ProjectsDir, projectID)
	if err != nil {
		return nil, nil, err
	}
	if !daw.ValidAudioRef(ref) {
		return nil, nil, fmt.Errorf("%w: audio ref %q", daw.ErrInvalid, ref)
	}
	path := filepath.Join(projectDir, daw.AudioDir, ref)
	// Lstat first: a link or a folder under a valid name is not served.
	li, err := os.Lstat(path)
	if err != nil {
		if os.IsNotExist(err) {
			return nil, nil, daw.ErrNotFound
		}
		return nil, nil, err
	}
	if !li.Mode().IsRegular() {
		return nil, nil, daw.ErrNotFound
	}
	f, err := os.Open(path)
	if err != nil {
		if os.IsNotExist(err) {
			return nil, nil, daw.ErrNotFound
		}
		return nil, nil, err
	}
	fi, err := f.Stat()
	if err != nil {
		_ = f.Close()
		return nil, nil, err
	}
	return f, fi, nil
}

// baseName is the last path component of a name a browser sent, taken on both
// kinds of separator and without a drive letter. It refuses an empty name, a
// control character and a Windows device name (con.wav), which no real file
// has and which Windows would turn into a device.
func baseName(name string) (string, error) {
	if !utf8.ValidString(name) {
		return "", fmt.Errorf("%w: file name", daw.ErrInvalid)
	}
	for _, c := range name {
		if unicode.IsControl(c) {
			return "", fmt.Errorf("%w: file name has a control character", daw.ErrInvalid)
		}
	}
	name = strings.ReplaceAll(name, "\\", "/")
	if len(name) >= 2 && name[1] == ':' {
		name = name[2:]
	}
	name = strings.TrimRight(name, "/")
	if i := strings.LastIndex(name, "/"); i >= 0 {
		name = name[i+1:]
	}
	name = strings.TrimLeft(name, ".")
	if name == "" || strings.TrimSuffix(name, filepath.Ext(name)) == "" {
		return "", fmt.Errorf("%w: file name", daw.ErrInvalid)
	}
	if isDeviceName(name) {
		return "", fmt.Errorf("%w: reserved file name", daw.ErrInvalid)
	}
	return name, nil
}

func isDeviceName(name string) bool {
	stem := strings.ToUpper(strings.TrimRight(strings.SplitN(name, ".", 2)[0], " "))
	switch stem {
	case "CON", "PRN", "AUX", "NUL", "CONIN$", "CONOUT$":
		return true
	}
	return len(stem) == 4 && (strings.HasPrefix(stem, "COM") || strings.HasPrefix(stem, "LPT")) &&
		stem[3] >= '0' && stem[3] <= '9'
}

// slugOf lower-cases a name and keeps letters and digits of ASCII, "_" and
// "-"; every other run becomes one "-". No dot survives, so the ref has none
// but its extension. An empty result is "audio".
func slugOf(stem string) string {
	var b strings.Builder
	dash := false
	for _, c := range strings.ToLower(stem) {
		switch {
		case c >= 'a' && c <= 'z', c >= '0' && c <= '9', c == '_':
			b.WriteRune(c)
			dash = false
		default:
			if !dash && b.Len() > 0 {
				b.WriteByte('-')
			}
			dash = true
		}
	}
	s := strings.Trim(b.String(), "-")
	if len(s) > maxSlug {
		s = strings.Trim(s[:maxSlug], "-")
	}
	if s == "" {
		return "audio"
	}
	return s
}

// displayName shortens a name for display, on a character boundary.
func displayName(name string) string {
	if utf8.RuneCountInString(name) <= maxDisplayName {
		return name
	}
	r := []rune(name)
	return string(r[:maxDisplayName])
}

func randomPrefix() (string, error) {
	var b [4]byte
	if _, err := rand.Read(b[:]); err != nil {
		return "", err
	}
	return hex.EncodeToString(b[:]), nil
}
