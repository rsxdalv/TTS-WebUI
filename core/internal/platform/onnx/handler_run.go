package onnx

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"mime"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"
	"unicode/utf8"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/openai"
)

// MaxRunBody is the largest body of a run request: the audio as base64, and a
// little around it. Port 3000's relay allows the same.
const MaxRunBody = MaxAudio*4/3 + (1 << 20)

// SpeechRequest is the body of POST speech. Audio fields are base64 WAV (a
// data: URI is accepted).
type SpeechRequest struct {
	Package       string            `json:"package"`
	Input         string            `json:"input"`
	Voice         int               `json:"voice"`
	Speed         float64           `json:"speed"`
	Language      string            `json:"language,omitempty"`
	Reference     string            `json:"reference,omitempty"`
	ReferenceText string            `json:"reference_text,omitempty"`
	Options       map[string]string `json:"options,omitempty"`
	// Inline answers an InlineClip and saves nothing.
	Inline bool `json:"inline,omitempty"`
}

// AudioRequest is the body of POST transcribe, process and analyze.
type AudioRequest struct {
	Package string            `json:"package"`
	Audio   string            `json:"audio"`
	Options map[string]string `json:"options,omitempty"`
}

// TextRequest is the body of POST punctuate.
type TextRequest struct {
	Package string `json:"package"`
	Input   string `json:"input"`
}

// Clip is the answer of POST speech: where the clip went (relative to the
// install folder).
type Clip struct {
	Folder  string  `json:"folder"`
	Wav     string  `json:"wav"`
	PNG     string  `json:"png"`
	JSON    string  `json:"json"`
	Seconds float64 `json:"seconds"`
	Bytes   int     `json:"bytes"`
}

// AnalysisResult is the answer of POST transcribe and analyze. Folder and Wav are
// where History keeps the input clip with what was found.
type AnalysisResult struct {
	Text     string    `json:"text"`
	Segments []Segment `json:"segments"`
	Labels   []Label   `json:"labels"`
	Seconds  float64   `json:"seconds"`
	Folder   string    `json:"folder"`
	Wav      string    `json:"wav"`
	// Midi is the MIDI file kept beside the clip, "" for models that write none.
	Midi string `json:"midi,omitempty"`
}

// ProcessedFile is one file of a ProcessResult.
type ProcessedFile struct {
	Name    string  `json:"name"`
	Wav     string  `json:"wav"`
	Seconds float64 `json:"seconds"`
}

// ProcessResult is the answer of POST process.
type ProcessResult struct {
	Folder string          `json:"folder"`
	Files  []ProcessedFile `json:"files"`
}

// TextResult is the answer of POST punctuate; it is not kept in History, which
// holds audio.
type TextResult struct {
	Text string `json:"text"`
}

// decodeRun is decodeJSON with the larger body of a run request.
func decodeRun(w http.ResponseWriter, r *http.Request, v any) bool {
	if mt, _, err := mime.ParseMediaType(r.Header.Get("Content-Type")); err != nil || mt != "application/json" {
		writeErr(w, http.StatusBadRequest, "Content-Type must be application/json")
		return false
	}
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, MaxRunBody))
	dec.DisallowUnknownFields()
	if err := dec.Decode(v); err != nil {
		writeErr(w, http.StatusBadRequest, "bad JSON body")
		return false
	}
	return true
}

func decodeAudio(s string) ([]byte, error) {
	if strings.HasPrefix(s, "data:") {
		if _, after, ok := strings.Cut(s, ","); ok {
			s = after
		}
	}
	b, err := base64.StdEncoding.DecodeString(s)
	if err != nil {
		return nil, invalidf("the audio is not base64")
	}
	return b, nil
}

// run runs a request and answers its errors: 400 for a bad request, 499 when
// cancelled, 502 when the runtime fails or something is not installed. want is
// the shape the route is for.
func (h *Handler) run(w http.ResponseWriter, r *http.Request, want Shape, req Request) (Output, bool) {
	if m, ok := h.p.model(req.Package); ok && registry[m.Kind].Shape != want {
		writeErr(w, http.StatusBadRequest, fmt.Sprintf("%s is not a %s model", m.Title, want))
		return Output{}, false
	}
	out, err := h.p.Run(r.Context(), req)
	if err != nil {
		switch {
		case errors.Is(err, ErrInvalid):
			writeErr(w, http.StatusBadRequest, strings.TrimPrefix(err.Error(), ErrInvalid.Error()+": "))
		case r.Context().Err() != nil:
			h.logf("onnx %s: %s cancelled", req.Package, want)
			writeErr(w, 499, "cancelled")
		default:
			h.logf("onnx %s: %v", req.Package, err)
			writeErr(w, http.StatusBadGateway, err.Error())
		}
		return Output{}, false
	}
	return out, true
}

// label is the History folder label of a run: onnx_<dir> for speech (as it
// always was), onnx_<shape>_<dir> for the others; History links each to its page.
func label(shape Shape, dir string) string {
	if shape == ShapeSpeech {
		return "onnx_" + dir
	}
	return "onnx_" + string(shape) + "_" + dir
}

// titleText keeps characters a Windows folder name cannot hold out of the text
// History makes the folder name from.
func titleText(s string) string {
	s = strings.Map(func(r rune) rune {
		switch r {
		case '*', '<', '>', '|', '\t', '\r':
			return ' '
		}
		return r
	}, strings.TrimSpace(s))
	if utf8.RuneCountInString(s) > MaxText {
		s = string([]rune(s)[:MaxText])
	}
	return s
}

func (h *Handler) saveFailed(w http.ResponseWriter, pkg string, err error) {
	h.logf("onnx %s: %v", pkg, err)
	writeErr(w, http.StatusInternalServerError, "saving the clip in outputs/: "+err.Error())
}

// speech generates one clip and saves it with openai.SaveClip, in the layout
// History reads; History links such clips to /onnx. The metadata records speed 1
// whatever speed was asked.
func (h *Handler) speech(w http.ResponseWriter, r *http.Request) {
	var in SpeechRequest
	if !decodeRun(w, r, &in) {
		return
	}
	req := Request{Package: in.Package, Text: in.Input, Voice: in.Voice, Speed: in.Speed,
		Language: in.Language, ReferenceText: in.ReferenceText, Options: in.Options}
	if in.Reference != "" {
		b, err := decodeAudio(in.Reference)
		if err != nil {
			writeErr(w, http.StatusBadRequest, "the reference clip is not base64")
			return
		}
		req.Reference = b
	}
	out, ok := h.run(w, r, ShapeSpeech, req)
	if !ok {
		return
	}
	wav := out.Files[0].Wav
	if in.Inline {
		writeInline(w, wav)
		return
	}
	sv, secs, err := openai.SaveClip(h.p.root.Dir(), h.now(), label(ShapeSpeech, out.Model.Dir), titleText(in.Input), out.Model.Title, voiceName(in.Voice), wav)
	if err != nil {
		h.saveFailed(w, in.Package, err)
		return
	}
	h.logf("onnx %s: saved %s (%.1f s)", in.Package, sv.Folder, secs)
	writeJSON(w, http.StatusOK, Clip{Folder: sv.Folder, Wav: sv.Wav, PNG: sv.PNG, JSON: sv.JSON, Seconds: secs, Bytes: len(wav)})
}

func (h *Handler) audioRequest(w http.ResponseWriter, r *http.Request, shape Shape) (Output, bool) {
	var in AudioRequest
	if !decodeRun(w, r, &in) {
		return Output{}, false
	}
	b, err := decodeAudio(in.Audio)
	if err != nil {
		writeErr(w, http.StatusBadRequest, "the audio is not base64")
		return Output{}, false
	}
	return h.run(w, r, shape, Request{Package: in.Package, Audio: b, Options: in.Options})
}

// summary is the line History shows for an analyzed clip.
func summary(out Output) string {
	if out.Text != "" {
		return out.Text
	}
	if len(out.Labels) > 0 {
		var names []string
		for _, l := range out.Labels {
			names = append(names, l.Name)
		}
		return strings.Join(names, ", ")
	}
	return fmt.Sprintf("%d segments", len(out.Segments))
}

// listen serves transcribe and analyze: the input clip is kept in History with
// what was found.
func (h *Handler) listen(w http.ResponseWriter, r *http.Request, shape Shape) {
	out, ok := h.audioRequest(w, r, shape)
	if !ok {
		return
	}
	sv, _, err := openai.SaveClip(h.p.root.Dir(), h.now(), label(shape, out.Model.Dir), titleText(summary(out)), out.Model.Title, "", out.Input)
	if err != nil {
		h.saveFailed(w, out.Model.Package, err)
		return
	}
	res := AnalysisResult{Text: out.Text, Segments: out.Segments, Labels: out.Labels, Seconds: out.Seconds, Folder: sv.Folder, Wav: sv.Wav}
	if res.Segments == nil {
		res.Segments = []Segment{}
	}
	if res.Labels == nil {
		res.Labels = []Label{}
	}
	if out.Midi != nil {
		res.Midi = sv.Folder + "/" + path.Base(sv.Folder) + ".mid"
		if err := os.WriteFile(filepath.Join(h.p.root.Dir(), filepath.FromSlash(res.Midi)), out.Midi, 0o644); err != nil {
			_ = os.RemoveAll(filepath.Join(h.p.root.Dir(), filepath.FromSlash(sv.Folder)))
			h.saveFailed(w, out.Model.Package, err)
			return
		}
	}
	writeJSON(w, http.StatusOK, res)
}

// process saves the first file as the History clip and the others beside it as
// <folder>__<name>.wav, like audio.cpp's convert and separate.
func (h *Handler) process(w http.ResponseWriter, r *http.Request) {
	out, ok := h.audioRequest(w, r, ShapeProcess)
	if !ok {
		return
	}
	sv, secs, err := openai.SaveClip(h.p.root.Dir(), h.now(), label(ShapeProcess, out.Model.Dir), titleText(out.Files[0].Name), out.Model.Title, "", out.Files[0].Wav)
	if err != nil {
		h.saveFailed(w, out.Model.Package, err)
		return
	}
	res := ProcessResult{Folder: sv.Folder, Files: []ProcessedFile{{Name: out.Files[0].Name, Wav: sv.Wav, Seconds: secs}}}
	dir := filepath.Join(h.p.root.Dir(), filepath.FromSlash(sv.Folder))
	for _, f := range out.Files[1:] {
		name := path.Base(sv.Folder) + "__" + f.Name + ".wav"
		s, err := openai.CheckWav(f.Wav)
		if err == nil {
			err = os.WriteFile(filepath.Join(dir, name), f.Wav, 0o644)
		}
		if err != nil {
			_ = os.RemoveAll(dir)
			h.saveFailed(w, out.Model.Package, err)
			return
		}
		res.Files = append(res.Files, ProcessedFile{Name: f.Name, Wav: sv.Folder + "/" + name, Seconds: s})
	}
	writeJSON(w, http.StatusOK, res)
}

func (h *Handler) punctuate(w http.ResponseWriter, r *http.Request) {
	var in TextRequest
	if !decodeRun(w, r, &in) {
		return
	}
	out, ok := h.run(w, r, ShapePunctuate, Request{Package: in.Package, Text: in.Input})
	if !ok {
		return
	}
	writeJSON(w, http.StatusOK, TextResult{Text: out.Text})
}
