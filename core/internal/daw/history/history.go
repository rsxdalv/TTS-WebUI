// Package history writes audio made in the browser into History: a mixed-down
// DAW project (unit 3 of the DAW build) or a render of the Synth page.
//
// An entry is outputs/<dir>/<dir>.wav and outputs/<dir>/<dir>.json, with
// <dir> = "YYYY-MM-DD_HH-MM-SS__daw__<slug>". The JSON carries what the other
// History entries carry (see core/react_ui_backend/data_outputs.go: "date" as
// "YYYY-MM-DD HH:MM:SS.ffffff", "_version", "_hash_version", "text" (the
// project name), "model_name" ("daw"), "hash"), plus "project_id", "duration"
// (seconds) and "sample_rate" (Hz). The History page lists a folder when its
// JSON has a "date" and plays the .wav when there is no .ogg.
package history

import (
	"bufio"
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"os"
	"path/filepath"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/rsxdalv/TTS-WebUI/core/internal/daw"
)

// Entry is the metadata of an exported mix.
type Entry struct {
	// Name is the project name; it becomes "text" and, slugged, part of the folder name.
	Name      string
	ProjectID string
	// Duration in seconds; SampleRate in Hz.
	Duration   float64
	SampleRate int
	// Model is "model_name" and part of the folder name: "daw" when empty. The
	// server sets it, never the browser.
	Model string
	// Params, a JSON object, is saved as "params": how the audio was made.
	Params json.RawMessage
}

// Saved says where the mix went.
type Saved struct {
	// Dir is the folder name inside outputs/ ("2026-12-06_05-30-00__daw__my_song").
	Dir string `json:"dir"`
}

const (
	maxSlug     = 20
	maxText     = 200
	maxAttempts = 1000
	tempPrefix  = ".daw-export-"
	partName    = "mix.part"
)

// Slug turns a project name into at most 20 characters of [A-Za-z0-9_]
// ("untitled" when nothing is left). Any run of other characters becomes one "_".
func Slug(name string) string {
	var b strings.Builder
	pendingSep := false
	for _, r := range name {
		ok := r == '_' || (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9')
		if !ok {
			pendingSep = b.Len() > 0
			continue
		}
		if pendingSep {
			b.WriteByte('_')
			pendingSep = false
		}
		b.WriteRune(r)
	}
	s := b.String()
	if len(s) > maxSlug {
		s = s[:maxSlug]
	}
	s = strings.Trim(s, "_")
	if s == "" {
		return "untitled"
	}
	return s
}

// DirName is the folder name for an export made at now.
func DirName(now time.Time, slug string) string {
	return dirName(now, "daw", slug)
}

func dirName(now time.Time, model, slug string) string {
	return now.Format("2006-01-02_15-04-05") + "__" + model + "__" + slug
}

// meta is the JSON written next to the WAV.
type meta struct {
	Version     string  `json:"_version"`
	HashVersion string  `json:"_hash_version"`
	Text        string  `json:"text"`
	ModelName   string  `json:"model_name"`
	ProjectID   string  `json:"project_id"`
	Duration    float64 `json:"duration"`
	SampleRate  int     `json:"sample_rate"`
	Date        string  `json:"date"`
	Hash        string  `json:"hash"`

	Params json.RawMessage `json:"params,omitempty"`
}

// Write streams the WAV from wav (at most daw.MaxAudioBytes) into
// outputsDir/<dir>/ through a temp folder, writes the JSON, and never replaces an
// existing folder (a clash gets a numeric suffix). The folder appears under its
// real name only when both files are complete.
func Write(outputsDir string, now time.Time, e Entry, wav io.Reader) (Saved, error) {
	if math.IsNaN(e.Duration) || math.IsInf(e.Duration, 0) || e.Duration < 0 || e.SampleRate < 0 {
		return Saved{}, fmt.Errorf("%w: duration or sample rate", daw.ErrInvalid)
	}
	if e.ProjectID != "" && !daw.ValidProjectID(e.ProjectID) {
		return Saved{}, fmt.Errorf("%w: project id %q", daw.ErrInvalid, e.ProjectID)
	}
	if err := os.MkdirAll(outputsDir, 0o755); err != nil {
		return Saved{}, err
	}
	tmp, err := os.MkdirTemp(outputsDir, tempPrefix+"*")
	if err != nil {
		return Saved{}, err
	}
	defer os.RemoveAll(tmp) // gone after the rename; the cleanup of every failure

	hash, err := streamWAV(filepath.Join(tmp, partName), wav)
	if err != nil {
		return Saved{}, err
	}

	text := strings.TrimSpace(e.Name)
	if text == "" {
		text = "untitled"
	}
	for utf8.RuneCountInString(text) > maxText {
		_, size := utf8.DecodeLastRuneInString(text)
		text = text[:len(text)-size]
	}
	model := e.Model
	if model == "" {
		model = "daw"
	}
	m := meta{
		Version:     "0.0.1",
		HashVersion: "0.0.2",
		Text:        text,
		ModelName:   model,
		ProjectID:   e.ProjectID,
		Duration:    e.Duration,
		SampleRate:  e.SampleRate,
		Date:        now.Format("2006-01-02 15:04:05.000000"),
		Hash:        hash,
		Params:      e.Params,
	}
	var js bytes.Buffer
	enc := json.NewEncoder(&js)
	enc.SetEscapeHTML(false)
	enc.SetIndent("", "  ")
	if err := enc.Encode(m); err != nil {
		return Saved{}, err
	}

	base := dirName(now, model, Slug(e.Name))
	for i := 1; i <= maxAttempts; i++ {
		dir := base
		if i > 1 {
			dir = fmt.Sprintf("%s_%d", base, i)
		}
		final := filepath.Join(outputsDir, dir)
		if _, err := os.Lstat(final); err == nil {
			continue
		}
		wavPath := filepath.Join(tmp, dir+".wav")
		jsonPath := filepath.Join(tmp, dir+".json")
		if err := os.Rename(filepath.Join(tmp, partName), wavPath); err != nil {
			return Saved{}, err
		}
		if err := os.WriteFile(jsonPath, js.Bytes(), 0o644); err != nil {
			return Saved{}, err
		}
		if err := os.Rename(tmp, final); err != nil {
			// Someone took the name between the check and the rename: put the
			// files back and try the next one. Any other error ends here.
			if _, statErr := os.Lstat(final); statErr == nil {
				_ = os.Remove(jsonPath)
				if rerr := os.Rename(wavPath, filepath.Join(tmp, partName)); rerr != nil {
					return Saved{}, rerr
				}
				continue
			}
			return Saved{}, err
		}
		return Saved{Dir: dir}, nil
	}
	return Saved{}, errors.New("history: no free folder name")
}

// streamWAV copies wav to path (at most daw.MaxAudioBytes), checks that it
// starts like a WAV file and returns the SHA-256 of the content in hex.
func streamWAV(path string, wav io.Reader) (string, error) {
	br := bufio.NewReader(wav)
	head, err := br.Peek(12)
	if err != nil || string(head[0:4]) != "RIFF" || string(head[8:12]) != "WAVE" {
		return "", fmt.Errorf("%w: not a WAV file", daw.ErrInvalid)
	}
	f, err := os.OpenFile(path, os.O_CREATE|os.O_WRONLY|os.O_EXCL, 0o644)
	if err != nil {
		return "", err
	}
	h := sha256.New()
	n, err := io.Copy(io.MultiWriter(f, h), io.LimitReader(br, daw.MaxAudioBytes+1))
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		return "", err
	}
	if n > daw.MaxAudioBytes {
		return "", fmt.Errorf("%w: mix over %d bytes", daw.ErrTooLarge, int64(daw.MaxAudioBytes))
	}
	return hex.EncodeToString(h.Sum(nil)), nil
}
