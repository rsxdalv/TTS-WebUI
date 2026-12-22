package audiocpp

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"errors"
	"mime"
	"net"
	"net/http"
	"runtime"
	"strings"
	"sync"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/openai"
)

const (
	// TokenHeader carries the shared secret of the control API.
	TokenHeader = "X-TTS-Core-Token"
	// Prefix is where the handler is mounted on the control API.
	Prefix = "/api/audiocpp/"

	maxBody = 1 << 20
	// maxText is the longest text a generation takes (characters).
	maxText = 20000
)

// Handler is the control API of the platform: loopback and the X-TTS-Core-Token header,
// otherwise 403. A POST body that is read must be application/json without unknown fields.
//
//	GET  /api/audiocpp/status    the platform, its models (installed or not) and the server
//	POST /api/audiocpp/speech    {model, input, voice?, reference?, reference_text?, options?, inline?}: generate and
//	                             save to outputs/ (inline: answer {audio: base64 WAV, seconds, model, voice}, save nothing); 409 when busy or cancelled ("cancelled": true),
//	                             502 when generation fails
//	POST /api/audiocpp/process   {model, audio, reference?, reference_text?, options?}: run a voice
//	                             conversion (vc) or separation (sep) model on a WAV (base64 or data:
//	                             URI) and save every file it makes into one folder of outputs/; answers
//	                             {folder, model, task, seconds, files: [{name, wav, seconds}]}; errors
//	                             like speech (400, 409, 502); body at most 80 MiB (see audiotask.go)
//	POST /api/audiocpp/transcribe {model, audio, language?, options?}: speech to text with an asr model
//	                             (or a speech model that also transcribes) on a WAV (base64 or data: URI);
//	                             answers {model, text, language?, seconds, segments?, words?}, saves
//	                             nothing; errors like speech; body at most 80 MiB (see transcribe.go)
//	POST /api/audiocpp/cancel    stop the running generation; says whether the server had to be stopped
//	POST /api/audiocpp/stop      stop the server (it starts again with the next generation)
//	POST /api/audiocpp/uninstall {id}: delete a model's files (the server is stopped first); 404 for
//	                             an unknown or not installed model
//	POST /api/audiocpp/uninstall-runtime  delete the runtime (the server and its files), keep the models
//	POST /api/audiocpp/restore-runtime    install the removed runtime again (the same build);
//	                             streams progress as NDJSON
type Handler struct {
	root  paths.Root
	token string
	logf  func(string, ...any)
	// Now is the clock of the saved clip's name (tests).
	Now func() time.Time
}

// NewHandler returns the handler.
func NewHandler(root paths.Root, token string, logf func(string, ...any)) *Handler {
	if logf == nil {
		logf = func(string, ...any) {}
	}
	return &Handler{root: root, token: token, logf: logf, Now: time.Now}
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func writeErr(w http.ResponseWriter, code int, msg string) {
	writeJSON(w, code, map[string]string{"error": msg})
}

func (h *Handler) authorized(r *http.Request) bool {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	if ip := net.ParseIP(host); ip == nil || !ip.IsLoopback() || h.token == "" {
		return false
	}
	got := sha256.Sum256([]byte(r.Header.Get(TokenHeader)))
	want := sha256.Sum256([]byte(h.token))
	return subtle.ConstantTimeCompare(got[:], want[:]) == 1
}

// ModelInfo is one model on the status page.
type ModelInfo struct {
	ID           string   `json:"id"`
	Package      string   `json:"package"`
	Name         string   `json:"name"`
	Installed    bool     `json:"installed"`
	Voices       []string `json:"voices"`
	DefaultVoice string   `json:"default_voice"`
	SizeMB       int      `json:"size_mb"`
	License      string   `json:"license"`
	// Verified is true for a model somebody ran in this app; a generated one is
	// installed with its checksums checked and nothing more is known.
	Verified bool   `json:"verified"`
	Family   string `json:"family"`
	// BuildOf is the extension package of the Python model this is another build of; Group and GroupTitle
	// fold the models of a family with no Python build into one entry (see build.go).
	BuildOf    string `json:"build_of,omitempty"`
	Group      string `json:"group,omitempty"`
	GroupTitle string `json:"group_title,omitempty"`
	// VariantLabel is a short name for the menu when the catalog name is long ("English q8").
	VariantLabel string   `json:"variant_label,omitempty"`
	Mode         string   `json:"mode"`
	Languages    []string `json:"languages,omitempty"`
	Commercial   string   `json:"commercial_use,omitempty"`
	// Repo is the Hugging Face repository when it is not audio-cpp/audio.cpp-gguf.
	Repo string `json:"repo,omitempty"`
	// Clone is true when the model takes a reference clip (with no voices it needs one).
	Clone bool `json:"clone,omitempty"`
	// ReferenceText is "optional" or "required" when the model takes the reference clip's transcript.
	ReferenceText string `json:"reference_text,omitempty"`
	// Files is how many model (GGUF) files it has.
	Files int `json:"model_files,omitempty"`
	// Dir is the model's folder under platforms/audiocpp/models (Settings > Storage pairs it with its size on disk).
	Dir string `json:"dir"`
	// Task is "tts", "sfx" (sound effects) or "music". For the last two Input of POST speech is
	// a prompt and there are no voices; a speech model may list Options too (instruct, guidance_scale ...).
	// Options lists what a request may carry. "vc" (voice
	// conversion) and "sep" (stem separation) take audio, not text: they run through POST process.
	Task    string   `json:"task"`
	Options []Option `json:"options,omitempty"`
	// NeedsReference is true for a voice conversion model (task "vc") that converts to the
	// voice of a reference clip: POST process must carry one. A sep model takes none.
	NeedsReference bool `json:"needs_reference,omitempty"`
	// InputRate is the sample rate a vc or sep model wants its input at, when it has one;
	// process converts the input to it, so a client need not.
	InputRate int `json:"input_rate,omitempty"`
	// Transcribes is true for a model that turns speech into text (POST transcribe): task "asr",
	// or a speech model whose family does both. MaxSeconds is the longest recording it hears,
	// when it has a limit.
	Transcribes bool `json:"transcribes,omitempty"`
	MaxSeconds  int  `json:"max_seconds,omitempty"`
	// Accompanies is true for a music model that plays along with a recording: POST speech takes
	// its track as audio and its style clip as reference, and its prompt may be empty.
	Accompanies bool `json:"accompanies,omitempty"`
	// NeedsEngine is why the model cannot run on the installed audio.cpp ("" when it can): its family
	// is in no release the app pins. Installing its files is allowed.
	NeedsEngine string `json:"needs_engine,omitempty"`
}

// StatusAnswer is GET status.
type StatusAnswer struct {
	// Supported is false on an OS and architecture with no pinned build.
	Supported bool   `json:"supported"`
	Ready     bool   `json:"ready"`
	Detail    string `json:"detail"`
	Version   string `json:"version"`
	Row       string `json:"row,omitempty"`
	Rows      []Row  `json:"rows"`
	// Models are all the pinned models, installed or not.
	Models []ModelInfo `json:"models"`
	Server Info        `json:"server"`
}

// Status is the answer of GET status.
func Status(ctx context.Context, root paths.Root) StatusAnswer {
	p := New(Options{Root: root})
	st := p.Status(ctx)
	_, err := ArchiveFor(runtime.GOOS, runtime.GOARCH, RowCPU)
	a := StatusAnswer{Supported: err == nil, Ready: st.Ready, Detail: st.Detail, Version: Version, Rows: Rows,
		Models: []ModelInfo{}, Server: ServerFor(root).Info()}
	if err != nil {
		a.Detail = err.Error()
	}
	if s, ok := p.Info(); ok {
		a.Row = s.Row
	}
	for _, m := range p.models {
		a.Models = append(a.Models, ModelInfo{ID: m.ID, Package: m.Package, Name: m.Name, Voices: m.Voices,
			DefaultVoice: m.DefaultVoice, SizeMB: m.SizeMB(), License: m.License,
			Verified: m.Verified, Family: m.Family, BuildOf: m.build().Of, Group: m.build().Group, GroupTitle: m.build().GroupTitle, VariantLabel: m.variantLabel(), Mode: m.mode(), Languages: m.Languages, Commercial: m.Commercial,
			Repo: m.Repo, Clone: m.Clone, ReferenceText: m.ReferenceText, Files: len(m.ModelFiles()), Dir: m.Dir, Task: m.task(), Options: m.Options, NeedsReference: m.needsReference(), InputRate: m.inputRate(), Transcribes: m.Transcribes(), MaxSeconds: m.maxSeconds(), Accompanies: m.accompanies(), NeedsEngine: p.EngineNote(m),
			Installed: p.EntryStatus(ctx, platform.Entry{Package: m.Package}).Installed})
	}
	return a
}

// restoring is held while a runtime is being restored: one download at a time.
var restoring sync.Mutex

// restoreRuntime streams one JSON object per line: {"line": "..."} for the progress and a last
// {"done": true, "ok": bool}. With nothing to restore it answers 404, and while another restore
// runs 409, before anything streams; a request that is cancelled (the browser went away) stops
// the download.
func (h *Handler) restoreRuntime(w http.ResponseWriter, r *http.Request) {
	p := New(Options{Root: h.root})
	if _, ok := p.RemovedRuntime(); !ok {
		writeErr(w, http.StatusNotFound, ErrNothingToRestore.Error())
		return
	}
	if !restoring.TryLock() {
		writeErr(w, http.StatusConflict, "the runtime is being restored: wait for it")
		return
	}
	defer restoring.Unlock()
	w.Header().Set("Content-Type", "application/x-ndjson")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	flusher, _ := w.(http.Flusher)
	enc := json.NewEncoder(w)
	send := func(v any) {
		_ = enc.Encode(v)
		if flusher != nil {
			flusher.Flush()
		}
	}
	err := p.RestoreRuntime(r.Context(), func(line string) {
		h.logf("audiocpp restore: %s", line)
		send(map[string]string{"line": line})
	})
	if err != nil {
		h.logf("audiocpp restore: %v", err)
		send(map[string]string{"line": "Failed: " + err.Error()})
	}
	send(map[string]any{"done": true, "ok": err == nil})
}

// SpeechRequest is POST speech.
type SpeechRequest struct {
	Model string `json:"model"`
	Input string `json:"input"`
	Voice string `json:"voice"`
	// Reference is a WAV of the voice to clone, base64 (a data: URI is fine); it replaces
	// Voice. ReferenceText is its transcript.
	Reference     string `json:"reference,omitempty"`
	ReferenceText string `json:"reference_text,omitempty"`
	// Audio is the track a music model that listens plays along with (a WAV, base64, a data: URI is
	// fine); Reference is then that model's style clip. Only such a model takes it.
	Audio string `json:"audio,omitempty"`
	// Options are the request options of the model (duration_sec, seed, instruct, guidance_scale,
	// num_steps ...); Input is its prompt. The model's own list says which exist.
	Options map[string]any `json:"options,omitempty"`
	// Inline asks for the audio in the answer ({audio: base64 WAV, seconds, model, voice}) instead of
	// a saved clip: nothing goes to outputs/. The MCP tools use it; saving is the host's choice.
	Inline bool `json:"inline,omitempty"`
}

// InlineResult is the answer of POST speech with inline set.
type InlineResult struct {
	Audio   string  `json:"audio"`
	Seconds float64 `json:"seconds"`
	Model   string  `json:"model"`
	Voice   string  `json:"voice"`
}

// Result is the answer of POST speech: where the clip went.
type Result struct {
	Folder  string  `json:"folder"`
	Wav     string  `json:"wav"`
	PNG     string  `json:"png"`
	JSON    string  `json:"json"`
	Seconds float64 `json:"seconds"`
	Model   string  `json:"model"`
	Voice   string  `json:"voice"`
}

func decode(w http.ResponseWriter, r *http.Request, v any) error {
	return decodeLimit(w, r, v, maxBody)
}

// maxSpeechBody is a speech request with a reference clip (5 MiB of WAV as base64) and, for a
// music model that plays along, the track (up to MaxProcessAudio): the same as a process request.
const maxSpeechBody = maxProcessBody

func decodeLimit(w http.ResponseWriter, r *http.Request, v any, limit int64) error {
	if mt, _, err := mime.ParseMediaType(r.Header.Get("Content-Type")); err != nil || mt != "application/json" {
		return errors.New("Content-Type must be application/json")
	}
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, limit))
	dec.DisallowUnknownFields()
	if err := dec.Decode(v); err != nil {
		return errors.New("bad JSON body")
	}
	return nil
}

// ServeHTTP implements http.Handler.
func (h *Handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if !h.authorized(r) {
		writeErr(w, http.StatusForbidden, "forbidden")
		return
	}
	rest, ok := strings.CutPrefix(r.URL.Path, Prefix)
	if !ok {
		writeErr(w, http.StatusNotFound, "not found")
		return
	}
	method := func(want string) bool {
		if r.Method == want {
			return true
		}
		w.Header().Set("Allow", want)
		writeErr(w, http.StatusMethodNotAllowed, "method not allowed")
		return false
	}
	srv := ServerFor(h.root)
	switch rest {
	case "status":
		if method(http.MethodGet) {
			writeJSON(w, http.StatusOK, Status(r.Context(), h.root))
		}
	case "cancel":
		if method(http.MethodPost) {
			cr := srv.Cancel()
			h.logf("audiocpp: cancel: %+v", cr)
			writeJSON(w, http.StatusOK, cr)
		}
	case "stop":
		if method(http.MethodPost) {
			srv.Stop()
			writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
		}
	case "uninstall":
		if !method(http.MethodPost) {
			return
		}
		var in struct {
			ID string `json:"id"`
		}
		if err := decodeLimit(w, r, &in, maxBody); err != nil {
			writeErr(w, http.StatusBadRequest, err.Error())
			return
		}
		m, err := New(Options{Root: h.root}).RemoveModel(r.Context(), in.ID)
		switch {
		case errors.Is(err, ErrUnknownModel), errors.Is(err, ErrNotInstalled):
			writeErr(w, http.StatusNotFound, err.Error())
		case err != nil:
			h.logf("audiocpp: removing %s: %v", in.ID, err)
			writeErr(w, http.StatusInternalServerError, err.Error())
		default:
			h.logf("audiocpp: removed %s", m.ID)
			writeJSON(w, http.StatusOK, map[string]any{"id": m.ID, "removed": true})
		}
	case "uninstall-runtime":
		if !method(http.MethodPost) {
			return
		}
		var last string
		err := New(Options{Root: h.root}).RemoveRuntime(r.Context(), func(l string) { last = l })
		switch {
		case errors.Is(err, ErrNoRuntime):
			writeErr(w, http.StatusNotFound, err.Error())
		case err != nil:
			h.logf("audiocpp: removing the runtime: %v", err)
			writeErr(w, http.StatusInternalServerError, err.Error())
		default:
			h.logf("audiocpp: %s", last)
			writeJSON(w, http.StatusOK, map[string]any{"removed": true})
		}
	case "restore-runtime":
		if method(http.MethodPost) {
			h.restoreRuntime(w, r)
		}
	case "transcribe":
		if !method(http.MethodPost) {
			return
		}
		h.transcribe(w, r, srv)
	case "process":
		if !method(http.MethodPost) {
			return
		}
		h.process(w, r, srv)
	case "speech":
		if !method(http.MethodPost) {
			return
		}
		var in SpeechRequest
		if err := decodeLimit(w, r, &in, maxSpeechBody); err != nil {
			writeErr(w, http.StatusBadRequest, err.Error())
			return
		}
		if len([]rune(in.Input)) > maxText {
			writeErr(w, http.StatusBadRequest, "the text is longer than 20000 characters")
			return
		}
		var ref []byte
		if in.Reference != "" {
			b64 := in.Reference
			if i := strings.Index(b64, ","); strings.HasPrefix(b64, "data:") && i > 0 {
				b64 = b64[i+1:]
			}
			var err error
			if ref, err = base64.StdEncoding.DecodeString(b64); err != nil {
				writeErr(w, http.StatusBadRequest, "the reference is not base64")
				return
			}
		}
		var track []byte
		if in.Audio != "" {
			var err error
			if track, err = decodeAudioField("audio", in.Audio); err != nil {
				writeErr(w, http.StatusBadRequest, err.Error())
				return
			}
		}
		clip, err := srv.Speak(r.Context(), SpeakRequest{Model: in.Model, Input: in.Input, Voice: in.Voice, Reference: ref, ReferenceText: in.ReferenceText, Audio: track, Options: in.Options})
		switch {
		case errors.Is(err, ErrCancelled):
			writeJSON(w, http.StatusConflict, map[string]any{"error": err.Error(), "cancelled": true})
			return
		case errors.Is(err, ErrBusy):
			writeErr(w, http.StatusConflict, err.Error())
			return
		case errors.As(err, new(RequestError)):
			writeErr(w, http.StatusBadRequest, err.Error())
			return
		case err != nil:
			h.logf("audiocpp: generate failed: %v", err)
			writeErr(w, http.StatusBadGateway, err.Error())
			return
		}
		if in.Inline {
			writeJSON(w, http.StatusOK, InlineResult{Audio: base64.StdEncoding.EncodeToString(clip.WAV),
				Seconds: clip.Seconds, Model: clip.Model.ID, Voice: clip.Voice})
			return
		}
		saved := in.Input
		if strings.TrimSpace(saved) == "" {
			saved = "(no style prompt)" // a music model that listens may have none
		}
		sv, secs, err := openai.SaveClipFrom(studioPage(clip.Model), h.root.Dir(), h.Now(), "audiocpp_"+clip.Model.ID, saved, clip.Model.ID, clip.Voice, clip.WAV)
		if err != nil {
			h.logf("audiocpp: saving the clip: %v", err)
			writeErr(w, http.StatusInternalServerError, "saving the clip in outputs/ failed: "+err.Error())
			return
		}
		h.logf("audiocpp: saved %s (%.1f s)", sv.Folder, secs)
		writeJSON(w, http.StatusOK, Result{Folder: sv.Folder, Wav: sv.Wav, PNG: sv.PNG, JSON: sv.JSON, Seconds: secs,
			Model: clip.Model.ID, Voice: clip.Voice})
	default:
		writeErr(w, http.StatusNotFound, "not found")
	}
}
