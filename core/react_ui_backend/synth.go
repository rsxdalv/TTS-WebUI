package react_ui_backend

// The routes of the Synth page (Tools > Synth). The sound is made in the
// browser; the server only keeps SoundFonts and saves a render into History.
//
//	GET  /api/synth/soundfonts          -> {"soundfonts":[{name,size}],"default":{name,size,installed}}
//	GET  /api/synth/soundfonts/{name}   -> the file in data/soundfonts, Range supported
//	POST /api/synth/soundfonts/default  -> downloads GeneralUser GS (pinned, checked)   LocalOnly
//	POST /api/synth/export  multipart "meta" (JSON {"name","duration","sampleRate",
//	     "params"}) and then "file" (the WAV)          -> {"dir"}                       LocalOnly
//
// A SoundFont the user copies into data/soundfonts is listed too.

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"math"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/daw"
	"github.com/rsxdalv/TTS-WebUI/core/internal/daw/history"
)

func init() {
	RegisterClaim(Claim{
		Switch: "synth",
		Patterns: []string{
			"GET /api/synth/soundfonts",
			"GET /api/synth/soundfonts/{name}",
			"POST /api/synth/soundfonts/default",
			"POST /api/synth/export",
		},
		LocalOnly: []string{
			"POST /api/synth/soundfonts/default",
			"POST /api/synth/export",
		},
		Handler: newSynth,
	})
}

// soundfontSource is a SoundFont the app can fetch: one commit of one file.
type soundfontSource struct {
	Name, URL, SHA256 string
	Size              int64
}

// generalUserGS is GeneralUser GS 2.0.3 by S. Christian Collins, under its own
// licence (free to use, also in software): github.com/mrbumpy409/GeneralUser-GS.
var generalUserGS = soundfontSource{
	Name:   "GeneralUser-GS.sf2",
	URL:    "https://raw.githubusercontent.com/mrbumpy409/GeneralUser-GS/684543d5e5efaef08d02be50dcda8d552478fa60/GeneralUser-GS.sf2",
	SHA256: "9575028c7a1f589f5770fccc8cff2734566af40cd26ed836944e9a5152688cfe",
	Size:   32319396,
}

const synthDownloadTimeout = 15 * time.Minute

// soundfontName is a plain file name with a SoundFont or DLS extension.
var soundfontName = regexp.MustCompile(`(?i)^[a-z0-9][a-z0-9 ._()+-]{0,120}\.(sf2|sf3|dls)$`)

type synthRoutes struct {
	dir     string // data/soundfonts
	outputs string
	source  soundfontSource
	client  *http.Client
	fetch   sync.Mutex // one download at a time
}

func newSynth(deps Deps) http.Handler {
	return newSynthRoutes(deps.Root, generalUserGS, http.DefaultClient)
}

func newSynthRoutes(root string, source soundfontSource, client *http.Client) *synthRoutes {
	return &synthRoutes{
		dir:     filepath.Join(root, "data", "soundfonts"),
		outputs: daw.OutputsDir(root),
		source:  source,
		client:  client,
	}
}

func (s *synthRoutes) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	switch {
	case r.URL.Path == "/api/synth/export" && r.Method == http.MethodPost:
		s.export(w, r)
	case r.URL.Path == "/api/synth/soundfonts/default" && r.Method == http.MethodPost:
		s.download(w, r)
	case r.URL.Path == "/api/synth/soundfonts" && r.Method == http.MethodGet:
		s.list(w)
	case r.Method == http.MethodGet:
		s.file(w, r, r.PathValue("name"))
	default:
		writeAPIError(w, http.StatusMethodNotAllowed, "method not allowed")
	}
}

type soundfontInfo struct {
	Name string `json:"name"`
	Size int64  `json:"size"`
}

func (s *synthRoutes) list(w http.ResponseWriter) {
	entries, err := os.ReadDir(s.dir)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		log.Printf("synth: %v", err)
		writeAPIError(w, http.StatusInternalServerError, "could not read data/soundfonts")
		return
	}
	found := []soundfontInfo{}
	installed := false
	for _, e := range entries {
		if !soundfontName.MatchString(e.Name()) {
			continue
		}
		info, err := os.Stat(filepath.Join(s.dir, e.Name()))
		if err != nil || !info.Mode().IsRegular() {
			continue
		}
		found = append(found, soundfontInfo{e.Name(), info.Size()})
		installed = installed || e.Name() == s.source.Name
	}
	writeJSONStatus(w, http.StatusOK, map[string]any{
		"soundfonts": found,
		"default":    map[string]any{"name": s.source.Name, "size": s.source.Size, "installed": installed},
	})
}

func (s *synthRoutes) file(w http.ResponseWriter, r *http.Request, name string) {
	if !soundfontName.MatchString(name) {
		writeAPIError(w, http.StatusBadRequest, "not a SoundFont file name")
		return
	}
	f, err := os.Open(filepath.Join(s.dir, name))
	if err != nil {
		writeAPIError(w, http.StatusNotFound, "not found")
		return
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil || !info.Mode().IsRegular() {
		writeAPIError(w, http.StatusNotFound, "not found")
		return
	}
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "private, no-cache") // revalidated by date, not re-sent
	http.ServeContent(w, r, name, info.ModTime(), f)
}

func (s *synthRoutes) download(w http.ResponseWriter, r *http.Request) {
	s.fetch.Lock()
	defer s.fetch.Unlock()
	dest := filepath.Join(s.dir, s.source.Name)
	if _, err := os.Stat(dest); err != nil {
		ctx, cancel := context.WithTimeout(r.Context(), synthDownloadTimeout)
		defer cancel()
		if err := s.fetchTo(ctx, dest); err != nil {
			log.Printf("synth: %v", err)
			writeAPIError(w, http.StatusBadGateway, "the SoundFont download failed: "+err.Error())
			return
		}
	}
	writeJSONStatus(w, http.StatusOK, soundfontInfo{s.source.Name, s.source.Size})
}

// fetchTo downloads the source to dest through a temporary file, which becomes
// dest only when its length and SHA-256 are the pinned ones.
func (s *synthRoutes) fetchTo(ctx context.Context, dest string) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, s.source.URL, nil)
	if err != nil {
		return err
	}
	resp, err := s.client.Do(req)
	if err != nil {
		return errors.New("could not reach the download server")
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("the download server answered %d", resp.StatusCode)
	}
	if err := os.MkdirAll(s.dir, 0o755); err != nil {
		return errors.New("could not create data/soundfonts")
	}
	tmp, err := os.CreateTemp(s.dir, ".download-*.part")
	if err != nil {
		return errors.New("could not write to data/soundfonts")
	}
	defer os.Remove(tmp.Name()) // gone after the rename
	hash := sha256.New()
	n, err := io.Copy(io.MultiWriter(tmp, hash), io.LimitReader(resp.Body, s.source.Size+1))
	if cerr := tmp.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		return errors.New("the download stopped early")
	}
	if n != s.source.Size || hex.EncodeToString(hash.Sum(nil)) != s.source.SHA256 {
		return errors.New("the file is not the expected one")
	}
	return os.Rename(tmp.Name(), dest)
}

type synthMeta struct {
	Name       string          `json:"name"`
	Duration   float64         `json:"duration"`
	SampleRate int             `json:"sampleRate"`
	Params     json.RawMessage `json:"params"`
}

// export saves a render into History. "meta" comes first so that the WAV can be
// streamed straight into its folder.
func (s *synthRoutes) export(w http.ResponseWriter, r *http.Request) {
	mr := multipartReader(w, r)
	if mr == nil {
		return
	}
	bad := func() {
		writeAPIError(w, http.StatusBadRequest, `the body needs a "meta" entry (JSON) and then a "file" entry (the WAV)`)
	}
	part, err := mr.NextPart()
	if err != nil || part.FormName() != "meta" {
		bad()
		return
	}
	raw, err := io.ReadAll(io.LimitReader(part, dawMaxMeta+1))
	var m synthMeta
	if err != nil || len(raw) > dawMaxMeta || json.Unmarshal(raw, &m) != nil ||
		math.IsNaN(m.Duration) || m.Duration < 0 || m.SampleRate < 0 || m.SampleRate > dawMaxSampleRate ||
		(len(m.Params) > 0 && !bytes.HasPrefix(bytes.TrimSpace(m.Params), []byte("{"))) {
		bad()
		return
	}
	part, err = mr.NextPart()
	if err != nil || part.FormName() != "file" {
		bad()
		return
	}
	saved, err := history.Write(s.outputs, time.Now(), history.Entry{
		Model:      "synth",
		Name:       strings.TrimSpace(m.Name),
		Duration:   m.Duration,
		SampleRate: m.SampleRate,
		Params:     m.Params,
	}, part)
	if err != nil {
		dawError(w, err)
		return
	}
	writeJSONStatus(w, http.StatusOK, saved)
}
