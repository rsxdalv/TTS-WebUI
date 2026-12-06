package react_ui_backend

// The DAW routes (unit 4 of the DAW build). They carry a request to
// core/internal/daw/{projects,media,history}, which check names, documents and
// file types; this file validates ids and refs before anything touches the
// disk and sets no path from the browser's text.
//
//	GET    /api/daw/projects                      -> {"projects":[{id,name,updatedAt,tracks,duration}]}
//	GET    /api/daw/projects/{id}                 -> the project document (404 when none)
//	PUT    /api/daw/projects/{id}   JSON document -> {"id","updatedAt"}        LocalOnly
//	DELETE /api/daw/projects/{id}                 -> {"deleted":true}          LocalOnly
//	POST   /api/daw/projects/{id}/audio  multipart "file"
//	                                              -> {"audioRef","name","size"} LocalOnly
//	GET    /api/daw/projects/{id}/audio/{ref}     -> the audio file, Range supported
//	POST   /api/daw/export  multipart "file" (the WAV) and "meta" (JSON
//	       {"name","projectId","duration","sampleRate"})
//	                                              -> {"dir"}                   LocalOnly
//
// Errors are {"error": "..."} with 400 (bad name or document), 404, 413 (over
// the limits in core/internal/daw) or 415 (not JSON, not multipart).
//
// Audio and the exported mix are streamed, never held whole in memory. For an
// export, "meta" before "file" streams straight into History; "file" first is
// spooled to a temporary file because History needs the facts to name the folder.

import (
	"encoding/json"
	"errors"
	"io"
	"log"
	"math"
	"mime"
	"mime/multipart"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/daw"
	"github.com/rsxdalv/TTS-WebUI/core/internal/daw/history"
	"github.com/rsxdalv/TTS-WebUI/core/internal/daw/media"
	"github.com/rsxdalv/TTS-WebUI/core/internal/daw/projects"
)

func init() {
	RegisterClaim(Claim{
		Switch: "daw",
		Patterns: []string{
			"GET /api/daw/projects",
			"GET /api/daw/projects/{id}",
			"PUT /api/daw/projects/{id}",
			"DELETE /api/daw/projects/{id}",
			"POST /api/daw/projects/{id}/audio",
			"GET /api/daw/projects/{id}/audio/{ref}",
			"POST /api/daw/export",
		},
		LocalOnly: []string{
			"PUT /api/daw/projects/{id}",
			"DELETE /api/daw/projects/{id}",
			"POST /api/daw/projects/{id}/audio",
			"POST /api/daw/export",
		},
		Handler: newDaw,
	})
}

const (
	// dawMultipartSlack is what a multipart body may add to the file it carries
	// (boundaries, headers, the small "meta" part).
	dawMultipartSlack = 1 << 20
	// dawMaxMeta is the largest "meta" part of an export.
	dawMaxMeta = 64 << 10
	// dawMaxName is the longest project name an export takes, in bytes.
	dawMaxName = 200
	// dawMaxSampleRate bounds the sample rate an export may claim.
	dawMaxSampleRate = 768000
)

type dawRoutes struct {
	store   *projects.Store
	library *media.Library
	outputs string
}

func newDaw(deps Deps) http.Handler {
	dir := daw.ProjectsDir(deps.Root)
	d := &dawRoutes{
		store:   projects.NewStore(dir),
		library: media.NewLibrary(dir),
		outputs: daw.OutputsDir(deps.Root),
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		id, ref := r.PathValue("id"), r.PathValue("ref")
		switch {
		case r.URL.Path == "/api/daw/export" && r.Method == http.MethodPost:
			d.export(w, r)
		case r.URL.Path == "/api/daw/projects" && r.Method == http.MethodGet:
			d.list(w)
		case ref != "" && r.Method == http.MethodGet:
			d.audioGet(w, r, id, ref)
		case strings.HasSuffix(r.URL.Path, "/audio") && r.Method == http.MethodPost:
			d.audioPost(w, r, id)
		case r.Method == http.MethodGet:
			d.get(w, id)
		case r.Method == http.MethodPut:
			d.put(w, r, id)
		case r.Method == http.MethodDelete:
			d.remove(w, id)
		default:
			writeAPIError(w, http.StatusMethodNotAllowed, "method not allowed")
		}
	})
}

// dawError answers for an error from the DAW packages. The messages of
// ErrInvalid come from the packages and name no path; the others are fixed.
func dawError(w http.ResponseWriter, err error) {
	var tooBig *http.MaxBytesError
	switch {
	case errors.Is(err, daw.ErrNotFound):
		writeAPIError(w, http.StatusNotFound, "not found")
	case errors.Is(err, daw.ErrInvalid):
		writeAPIError(w, http.StatusBadRequest, err.Error())
	case errors.Is(err, daw.ErrTooLarge), errors.As(err, &tooBig):
		writeAPIError(w, http.StatusRequestEntityTooLarge, "too large")
	default:
		log.Printf("daw: %v", err)
		writeAPIError(w, http.StatusInternalServerError, "the DAW could not do that")
	}
}

func badProjectID(w http.ResponseWriter) {
	writeAPIError(w, http.StatusBadRequest, "the project id is 1 to 64 characters of a-z, 0-9, -")
}

func (d *dawRoutes) list(w http.ResponseWriter) {
	list, err := d.store.List()
	if err != nil {
		dawError(w, err)
		return
	}
	if list == nil {
		list = []projects.Summary{}
	}
	writeJSONStatus(w, http.StatusOK, map[string]any{"projects": list})
}

func (d *dawRoutes) get(w http.ResponseWriter, id string) {
	if !daw.ValidProjectID(id) {
		badProjectID(w)
		return
	}
	doc, err := d.store.Get(id)
	if err != nil {
		dawError(w, err)
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(doc)
}

func (d *dawRoutes) put(w http.ResponseWriter, r *http.Request, id string) {
	if !daw.ValidProjectID(id) {
		badProjectID(w)
		return
	}
	if !requireJSON(w, r) {
		return
	}
	body, ok := readBodyLimit(w, r, daw.MaxProjectBytes)
	if !ok {
		return
	}
	sum, err := d.store.Put(id, body)
	if err != nil {
		dawError(w, err)
		return
	}
	writeJSONStatus(w, http.StatusOK, map[string]any{"id": sum.ID, "updatedAt": sum.UpdatedAt})
}

func (d *dawRoutes) remove(w http.ResponseWriter, id string) {
	if !daw.ValidProjectID(id) {
		badProjectID(w)
		return
	}
	if err := d.store.Delete(id); err != nil {
		dawError(w, err)
		return
	}
	writeJSONStatus(w, http.StatusOK, map[string]any{"deleted": true})
}

func (d *dawRoutes) audioGet(w http.ResponseWriter, r *http.Request, id, ref string) {
	if !daw.ValidProjectID(id) {
		badProjectID(w)
		return
	}
	if !daw.ValidAudioRef(ref) {
		writeAPIError(w, http.StatusBadRequest, "not an audio file name of this server")
		return
	}
	f, info, err := d.library.Open(id, ref)
	if err != nil {
		dawError(w, err)
		return
	}
	defer f.Close()
	// A ref names one file for good, so the browser may keep it for a while.
	w.Header().Set("Cache-Control", "private, max-age=3600")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	// The type comes from the extension the server chose, never from the
	// system's tables or from sniffing the bytes: a file of HTML named .wav must
	// not be shown as a page on this origin.
	w.Header().Set("Content-Type", dawAudioType(ref))
	w.Header().Set("Content-Security-Policy", "default-src 'none'; sandbox")
	http.ServeContent(w, r, ref, info.ModTime(), f)
}

// dawAudioType is the media type served for a ref (its extension is one of the
// daw.ValidAudioRef list).
func dawAudioType(ref string) string {
	ext := ref[strings.LastIndexByte(ref, '.')+1:]
	switch ext {
	case "wav":
		return "audio/wav"
	case "mp3":
		return "audio/mpeg"
	case "flac":
		return "audio/flac"
	case "m4a":
		return "audio/mp4"
	case "webm":
		return "audio/webm"
	default: // ogg, opus
		return "audio/ogg"
	}
}

// multipartReader opens the body as a stream of parts, refusing more than
// MaxAudioBytes plus some slack. It answers 415 itself and returns nil.
func multipartReader(w http.ResponseWriter, r *http.Request) *multipart.Reader {
	mt, params, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || mt != "multipart/form-data" || params["boundary"] == "" {
		writeAPIError(w, http.StatusUnsupportedMediaType, "Content-Type must be multipart/form-data")
		return nil
	}
	r.Body = http.MaxBytesReader(w, r.Body, daw.MaxAudioBytes+dawMultipartSlack)
	return multipart.NewReader(r.Body, params["boundary"])
}

func (d *dawRoutes) audioPost(w http.ResponseWriter, r *http.Request, id string) {
	if !daw.ValidProjectID(id) {
		badProjectID(w)
		return
	}
	mr := multipartReader(w, r)
	if mr == nil {
		return
	}
	for {
		part, err := mr.NextPart()
		if err == io.EOF {
			writeAPIError(w, http.StatusBadRequest, `the body needs a "file" entry with a file name`)
			return
		}
		if err != nil {
			dawError(w, err)
			return
		}
		if part.FormName() != "file" || part.FileName() == "" {
			continue // NextPart skips what was not read
		}
		saved, err := d.library.Save(id, part.FileName(), part)
		if err != nil {
			dawError(w, err)
			return
		}
		writeJSONStatus(w, http.StatusOK, saved)
		return
	}
}

// exportMeta is the "meta" entry of an export.
type exportMeta struct {
	Name       string  `json:"name"`
	ProjectID  string  `json:"projectId"`
	Duration   float64 `json:"duration"`
	SampleRate int     `json:"sampleRate"`
}

// readExportMeta reads and checks the "meta" part.
func readExportMeta(part io.Reader) (history.Entry, bool) {
	raw, err := io.ReadAll(io.LimitReader(part, dawMaxMeta+1))
	var m exportMeta
	if err != nil || len(raw) > dawMaxMeta || json.Unmarshal(raw, &m) != nil {
		return history.Entry{}, false
	}
	name := strings.TrimSpace(m.Name)
	ok := len(name) <= dawMaxName &&
		(m.ProjectID == "" || daw.ValidProjectID(m.ProjectID)) &&
		!math.IsNaN(m.Duration) && !math.IsInf(m.Duration, 0) && m.Duration >= 0 &&
		m.SampleRate >= 0 && m.SampleRate <= dawMaxSampleRate
	return history.Entry{Name: name, ProjectID: m.ProjectID, Duration: m.Duration, SampleRate: m.SampleRate}, ok
}

// export takes the mix ("file") and its facts ("meta"), in either order.
func (d *dawRoutes) export(w http.ResponseWriter, r *http.Request) {
	mr := multipartReader(w, r)
	if mr == nil {
		return
	}
	var (
		entry     history.Entry
		haveMeta  bool
		saved     history.Saved
		haveSaved bool
		spool     string // a WAV that came before "meta"
	)
	defer func() {
		if spool != "" {
			_ = os.Remove(spool)
		}
	}()
	for {
		part, err := mr.NextPart()
		if err == io.EOF {
			break
		}
		if err != nil {
			dawError(w, err)
			return
		}
		switch {
		case part.FormName() == "meta" && !haveMeta:
			var ok bool
			if entry, ok = readExportMeta(part); !ok {
				writeAPIError(w, http.StatusBadRequest, `"meta" must be JSON {"name","projectId","duration","sampleRate"}`)
				return
			}
			haveMeta = true
		case part.FormName() == "file" && !haveSaved && spool == "":
			if haveMeta {
				if saved, err = history.Write(d.outputs, time.Now(), entry, part); err != nil {
					dawError(w, err)
					return
				}
				haveSaved = true
				continue
			}
			if spool, err = spoolWAV(part); err != nil {
				dawError(w, err)
				return
			}
		}
	}
	if !haveMeta {
		writeAPIError(w, http.StatusBadRequest, `the body needs a "meta" entry`)
		return
	}
	if !haveSaved {
		if spool == "" {
			writeAPIError(w, http.StatusBadRequest, `the body needs a "file" entry (the WAV)`)
			return
		}
		f, err := os.Open(spool)
		if err != nil {
			dawError(w, err)
			return
		}
		defer f.Close()
		if saved, err = history.Write(d.outputs, time.Now(), entry, f); err != nil {
			dawError(w, err)
			return
		}
	}
	writeJSONStatus(w, http.StatusOK, saved)
}

// spoolWAV copies r to a temporary file and returns its name; on an error the
// file is already removed.
func spoolWAV(r io.Reader) (string, error) {
	f, err := os.CreateTemp("", "daw-export-*.wav")
	if err != nil {
		return "", err
	}
	n, err := io.Copy(f, io.LimitReader(r, daw.MaxAudioBytes+1))
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	if err == nil && n > daw.MaxAudioBytes {
		err = daw.ErrTooLarge
	}
	if err != nil {
		_ = os.Remove(f.Name())
		return "", err
	}
	return f.Name(), nil
}
