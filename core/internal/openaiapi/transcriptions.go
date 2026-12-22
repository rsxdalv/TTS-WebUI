package openaiapi

// POST /v1/audio/transcriptions, served by an engine that runs in its own venv
// (Whisper). The engine is not a harness server: its tab already is a Gradio app,
// so the listener calls the engine's own Gradio API (upload the file, run the
// endpoint, read the event stream) and makes OpenAI's answer from the text and
// the timed chunks it returns. Without such an engine (not in the catalog, or not
// installed) the request goes on to the Python server, as before. A model of this
// process (audio.cpp) is asked for by its id: transcriptions_local.go.

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"net/textproto"
	"path"
	"regexp"
	"strings"
	"time"
)

const (
	// OpenAI's limit for the audio file is 25 MB; the form fields come on top.
	maxTranscriptionBody = 26 << 20
	// transcribeTimeout bounds the whole request: starting the engine, loading the
	// model, long audio.
	transcribeTimeout = 15 * time.Minute
)

// STTEngine is the engine that serves transcriptions through the Gradio API of its
// tab.
type STTEngine struct {
	Package string
	// API is the api_name of the endpoint: (audio file, model, language) in, a JSON
	// object {"text", "chunks": [{"start", "end", "text"}]} out.
	API string
	// Default is the model that "whisper-1" (what OpenAI clients send) and an
	// empty model name stand for.
	Default string
}

// STT is what the listener asks the rest of the app about the transcription engine.
type STT interface {
	// Engine is the installed engine of the catalog that serves transcriptions; ok
	// is false when there is none.
	Engine() (STTEngine, bool)
	// Backend starts the engine when it is not running and returns the base address
	// of its Gradio app and the function to call when the request is over (an engine
	// with a request open is never stopped for being idle).
	Backend(ctx context.Context, e STTEngine) (base string, done func(), err error)
}

func (s *Server) sttEngine() (STTEngine, bool) {
	if s.opts.STT == nil {
		return STTEngine{}, false
	}
	e, ok := s.opts.STT.Engine()
	if !ok || e.Package == "" || !apiName.MatchString(e.API) {
		return STTEngine{}, false
	}
	return e, true
}

// apiName is what an endpoint name may look like: it ends up in a URL path.
var apiName = regexp.MustCompile(`^[A-Za-z0-9_]{1,80}$`)

type transcriptionForm struct {
	file     []byte
	filename string
	ctype    string
	model    string
	language string
	format   string
}

// transcriptions serves POST /v1/audio/transcriptions.
func (s *Server) transcriptions(w http.ResponseWriter, r *http.Request) {
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxTranscriptionBody))
	if err != nil {
		apiError(w, http.StatusRequestEntityTooLarge, "invalid_request_error", "the request is too large: the audio file may be at most 25 MB")
		return
	}
	eng, haveEngine := s.sttEngine()
	local := s.localModels(r.Context())
	if !haveEngine && len(local) == 0 {
		apiError(w, http.StatusServiceUnavailable, "server_error", "no transcription engine is installed: install the Whisper engine, or an audio.cpp or ONNX speech-to-text model")
		return
	}
	form, err := parseTranscription(r.Header.Get("Content-Type"), body)
	if err != nil {
		apiError(w, http.StatusBadRequest, "invalid_request_error", err.Error())
		return
	}
	if !knownFormat(form.format) {
		apiError(w, http.StatusBadRequest, "invalid_request_error", "response_format must be one of json, text, srt, verbose_json, vtt")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), transcribeTimeout)
	defer cancel()
	var res sttResult
	if model, ok := localModel(form.model, local, haveEngine); ok {
		res, err = s.transcribeLocal(ctx, model, form)
	} else if haveEngine {
		base, done, berr := s.opts.STT.Backend(ctx, eng)
		if berr != nil {
			if r.Context().Err() == nil {
				apiError(w, http.StatusServiceUnavailable, "server_error", berr.Error())
			}
			return
		}
		defer done()
		res, err = gradioTranscribe(ctx, base, eng, form, sttModel(form.model, eng))
	} else {
		apiError(w, http.StatusNotFound, "invalid_request_error",
			fmt.Sprintf("The model %q is not installed; installed transcription models: %s", form.model, strings.Join(local, ", ")))
		return
	}
	if err != nil {
		if r.Context().Err() != nil {
			return
		}
		var ee *engineError
		switch {
		case errors.As(err, &ee) && ee.msg != "":
			apiError(w, http.StatusBadRequest, "invalid_request_error", ee.msg)
		case errors.As(err, &ee):
			apiError(w, http.StatusInternalServerError, "server_error", "the transcription engine failed; its log has the details")
		case errors.Is(err, context.DeadlineExceeded):
			apiError(w, http.StatusGatewayTimeout, "server_error", "the transcription took too long")
		default:
			apiError(w, http.StatusBadGateway, "server_error", "the transcription engine did not answer: "+err.Error())
		}
		return
	}
	ct, out := renderTranscript(res, form)
	w.Header().Set("Content-Type", ct)
	_, _ = w.Write(out)
}

func parseTranscription(contentType string, body []byte) (transcriptionForm, error) {
	var f transcriptionForm
	mt, params, err := mime.ParseMediaType(contentType)
	if err != nil || mt != "multipart/form-data" || params["boundary"] == "" {
		return f, errors.New("the request must be multipart/form-data with a file")
	}
	form, err := multipart.NewReader(bytes.NewReader(body), params["boundary"]).ReadForm(maxTranscriptionBody)
	if err != nil {
		return f, errors.New("the form could not be read: " + err.Error())
	}
	defer form.RemoveAll()
	value := func(k string) string {
		if v := form.Value[k]; len(v) > 0 {
			return strings.TrimSpace(v[0])
		}
		return ""
	}
	fhs := form.File["file"]
	if len(fhs) == 0 {
		return f, errors.New("the form has no file: send the audio as the field \"file\"")
	}
	fh, err := fhs[0].Open()
	if err != nil {
		return f, errors.New("the file could not be read")
	}
	defer fh.Close()
	if f.file, err = io.ReadAll(fh); err != nil || len(f.file) == 0 {
		return f, errors.New("the audio file is empty")
	}
	f.filename = safeFilename(fhs[0].Filename)
	f.ctype = fhs[0].Header.Get("Content-Type")
	if f.ctype == "" {
		f.ctype = "application/octet-stream"
	}
	f.model, f.language, f.format = value("model"), value("language"), strings.ToLower(value("response_format"))
	return f, nil
}

var unsafeNameChars = regexp.MustCompile(`[^A-Za-z0-9._-]`)

// safeFilename keeps the extension (it helps the decoder) and nothing that could
// be a path.
func safeFilename(name string) string {
	name = path.Base(strings.ReplaceAll(name, `\`, "/"))
	name = unsafeNameChars.ReplaceAllString(name, "_")
	if name == "" || name == "." || name == ".." {
		return "audio"
	}
	if len(name) > 80 {
		name = name[len(name)-80:]
	}
	return name
}

// sttModel is the engine's name for the model a client asked for: "whisper-1" and
// nothing mean the default, "whisper-tiny.en" means "openai/whisper-tiny.en", and
// the engine refuses names it does not serve.
func sttModel(requested string, e STTEngine) string {
	m := strings.TrimSpace(requested)
	switch {
	case m == "" || m == "whisper-1":
		return e.Default
	case strings.HasPrefix(m, "whisper-") && !strings.Contains(m, "/"):
		return "openai/" + m
	}
	return m
}

// engineError is the engine saying no. msg is what the engine wants the client to
// read (a gr.Error); it is empty for any other failure, whose text stays in the
// engine's log.
type engineError struct{ msg string }

func (e *engineError) Error() string { return "the engine failed: " + e.msg }

type sttChunk struct {
	Start float64  `json:"start"`
	End   *float64 `json:"end"`
	Text  string   `json:"text"`
}

type sttResult struct {
	Text   string     `json:"text"`
	Chunks []sttChunk `json:"chunks"`
	Model  string     `json:"model"`
	// Language and Duration are filled by a local model; the Gradio engine sends neither.
	Language string  `json:"-"`
	Duration float64 `json:"-"`
	// Error is the engine refusing the request (an unknown model, a language the
	// model does not take). It is data and not an "error" event because Gradio
	// sends the text of a raised error to the call API only when its app shows
	// errors; the stream then says "error" with no message.
	Error string `json:"error"`
}

// gradioTranscribe runs the engine's endpoint: upload the file, call, read the
// event stream. This is the call API of Gradio 5 (and of the zero-gradio shim).
func gradioTranscribe(ctx context.Context, base string, e STTEngine, f transcriptionForm, model string) (sttResult, error) {
	var res sttResult
	// 1. upload
	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)
	h := make(textproto.MIMEHeader)
	h.Set("Content-Disposition", fmt.Sprintf(`form-data; name="files"; filename=%q`, f.filename))
	h.Set("Content-Type", f.ctype)
	part, err := mw.CreatePart(h)
	if err != nil {
		return res, err
	}
	_, _ = part.Write(f.file)
	_ = mw.Close()
	var paths []string
	if err := gradioDo(ctx, http.MethodPost, base+"/gradio_api/upload", mw.FormDataContentType(), &buf, func(rc io.Reader) error {
		return json.NewDecoder(io.LimitReader(rc, 1<<20)).Decode(&paths)
	}); err != nil {
		return res, fmt.Errorf("uploading the audio: %w", err)
	}
	if len(paths) != 1 {
		return res, errors.New("the engine did not take the audio file")
	}
	// 2. call
	call, _ := json.Marshal(map[string]any{"data": []any{
		map[string]any{"path": paths[0], "orig_name": f.filename, "meta": map[string]any{"_type": "gradio.FileData"}},
		model,
		f.language,
	}})
	var started struct {
		EventID string `json:"event_id"`
	}
	if err := gradioDo(ctx, http.MethodPost, base+"/gradio_api/call/"+e.API, "application/json", bytes.NewReader(call), func(rc io.Reader) error {
		return json.NewDecoder(io.LimitReader(rc, 1<<20)).Decode(&started)
	}); err != nil {
		return res, fmt.Errorf("starting the transcription: %w", err)
	}
	if !apiName.MatchString(started.EventID) {
		return res, errors.New("the engine did not start the transcription")
	}
	// 3. the event stream: "event: complete" with the outputs, or "event: error"
	err = gradioDo(ctx, http.MethodGet, base+"/gradio_api/call/"+e.API+"/"+started.EventID, "", nil, func(rc io.Reader) error {
		sc := bufio.NewScanner(rc)
		sc.Buffer(make([]byte, 64<<10), 8<<20)
		event := ""
		for sc.Scan() {
			line := sc.Text()
			switch {
			case strings.HasPrefix(line, "event:"):
				event = strings.TrimSpace(strings.TrimPrefix(line, "event:"))
			case strings.HasPrefix(line, "data:"):
				data := strings.TrimSpace(strings.TrimPrefix(line, "data:"))
				switch event {
				case "complete":
					var out []json.RawMessage
					if json.Unmarshal([]byte(data), &out) != nil || len(out) == 0 || json.Unmarshal(out[0], &res) != nil {
						return errors.New("the engine's answer is not what was expected")
					}
					if res.Error != "" {
						return &engineError{msg: res.Error}
					}
					return nil
				case "error":
					var msg string
					_ = json.Unmarshal([]byte(data), &msg) // null or not a string: no message for the client
					return &engineError{msg: msg}
				}
			}
		}
		if err := sc.Err(); err != nil {
			return err
		}
		return errors.New("the engine ended the stream without an answer")
	})
	return res, err
}

// gradioDo makes one request to the engine and hands the body of a 200 answer to read.
func gradioDo(ctx context.Context, method, url, contentType string, body io.Reader, read func(io.Reader) error) error {
	req, err := http.NewRequestWithContext(ctx, method, url, body)
	if err != nil {
		return err
	}
	if contentType != "" {
		req.Header.Set("Content-Type", contentType)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("the engine answered %d", resp.StatusCode)
	}
	return read(resp.Body)
}

func knownFormat(f string) bool {
	switch f {
	case "", "json", "text", "srt", "verbose_json", "vtt":
		return true
	}
	return false
}

type segment struct {
	Start, End float64
	Text       string
}

// segments are the chunks with an end for every one: the last chunk of Whisper has
// none when the audio ends inside it; it ends where the next one starts, or after
// a guess from its length.
func (r sttResult) segments() []segment {
	var out []segment
	for i, c := range r.Chunks {
		end := 0.0
		switch {
		case c.End != nil:
			end = *c.End
		case i+1 < len(r.Chunks):
			end = r.Chunks[i+1].Start
		default:
			end = c.Start + guessSeconds(c.Text)
		}
		out = append(out, segment{c.Start, end, strings.TrimSpace(c.Text)})
	}
	if len(out) == 0 && strings.TrimSpace(r.Text) != "" {
		out = append(out, segment{0, guessSeconds(r.Text), strings.TrimSpace(r.Text)})
	}
	return out
}

func guessSeconds(text string) float64 {
	if s := 0.4 * float64(len(strings.Fields(text))); s > 1 {
		return s
	}
	return 1
}

func renderTranscript(res sttResult, f transcriptionForm) (contentType string, body []byte) {
	text := strings.TrimSpace(res.Text)
	segs := res.segments()
	switch f.format {
	case "text":
		return "text/plain; charset=utf-8", []byte(text + "\n")
	case "srt", "vtt":
		var b strings.Builder
		if f.format == "vtt" {
			b.WriteString("WEBVTT\n\n")
		}
		for i, s := range segs {
			if f.format == "srt" {
				fmt.Fprintf(&b, "%d\n", i+1)
			}
			fmt.Fprintf(&b, "%s --> %s\n%s\n\n", cueTime(s.Start, f.format), cueTime(s.End, f.format), s.Text)
		}
		ct := "application/x-subrip; charset=utf-8"
		if f.format == "vtt" {
			ct = "text/vtt; charset=utf-8"
		}
		return ct, []byte(b.String())
	case "verbose_json":
		out := make([]map[string]any, 0, len(segs))
		duration := 0.0
		for i, s := range segs {
			out = append(out, map[string]any{"id": i, "seek": 0, "start": s.Start, "end": s.End, "text": s.Text})
			if s.End > duration {
				duration = s.End
			}
		}
		lang := f.language
		if res.Language != "" {
			lang = res.Language
		}
		if res.Duration > 0 {
			duration = res.Duration
		}
		if lang == "" && strings.HasSuffix(res.Model, ".en") {
			lang = "english"
		}
		b, _ := json.Marshal(map[string]any{"task": "transcribe", "language": lang, "duration": duration, "text": text, "segments": out})
		return "application/json", b
	}
	b, _ := json.Marshal(map[string]string{"text": text})
	return "application/json", b
}

// cueTime is a time as SRT (00:00:01,500) or WebVTT (00:00:01.500) writes it.
func cueTime(sec float64, format string) string {
	ms := int64(sec*1000 + 0.5)
	if ms < 0 {
		ms = 0
	}
	sep := ","
	if format == "vtt" {
		sep = "."
	}
	return fmt.Sprintf("%02d:%02d:%02d%s%03d", ms/3600000, ms/60000%60, ms/1000%60, sep, ms%1000)
}
