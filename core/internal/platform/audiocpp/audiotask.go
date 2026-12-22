package audiocpp

// Audio in, audio out: the vc (voice conversion) and sep (stem separation) tasks.
//
// What audio.cpp v0.9.6 says about them (docs/audio_tools.md, docs/models/<family>.md,
// app/server/api.md#post-v1tasksrun, and app/server/server_protocol.cpp / runtime.cpp for the
// answer, which the docs only show for the stream route):
//
//   - The server entry's "task" is "vc" or "sep" (server README: {"id":"sep", "task":"sep"};
//     the Tone Color VC doc's example config has "task":"vc"). Both are offline: nothing is
//     streamed and closing the request does not stop the run (a cancel stops the server, as
//     for the gen models).
//   - POST /v1/tasks/run takes {"model": id, "request": {...}}. The input is
//     request.audio_base64 (a Base64 WAV or a data:audio/wav;base64 URI; "audio" is a
//     server-side path and is not used here). A voice conversion model also takes the target
//     voice as request.voice_ref {"type":"base64","data":<WAV>} (at most 5 MiB inline, the
//     "reference clip" of speech), and the model's own options as request.options.
//   - The WAV "must meet the model's input sample-rate and channel requirements": HTDemucs,
//     HTDemucs 6 stems, BS-RoFormer and Mel-Band RoFormer take 44.1 kHz (BS-RoFormer mono or
//     stereo), so Process resamples the input to Model.inputRate. Tone Color VC takes 22.05 kHz
//     only (its server refuses other rates when the build has no libsoxr; found on a real run):
//     Process resamples the clip and the reference to that. MiocCodec resampled inside on a real
//     run (24 kHz in, 44.1 kHz out); MeanVC2 resamples to 16 kHz per its doc; Seed-VC and RVC
//     were not checked. The other separation families (MossFormer2, TF-GridNet) list no rate,
//     so those get the file as it is.
//   - The answer is the generic task result: "audio" (Base64 WAV, with "sample_rate" and
//     "channels") for a model with one output, "named_audio_outputs": [{"id", "audio",
//     "sample_rate", "channels"}] for a model with several (stems: vocals, drums, bass ...;
//     BS-RoFormer writes vocals and a derived instrumental). A run answers WAV at the model's
//     own rate (Tone Color VC 22.05 kHz mono, stems at 44.1 kHz).
//   - Seed-VC keeps one route per loaded session and runs singing as another task (seedvc.go).
//   - max_request_body_bytes of the server config bounds the whole JSON body, input audio
//     and Base64 expansion included (default 2 GiB; this platform's config sets
//     serverBodyLimit, because the 1 MiB it had for speech cannot hold a song).
//
// Not verified against a real server: every shape above was read from the docs and the
// server's C++ source, and run only against the fake server of the tests. The exact ids of
// the named outputs, whether a mono input is accepted by HTDemucs, the Vulkan speed of the
// separation models on the GTX 1070 and the memory they need are unknown.

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/openai"
)

const (
	// MaxProcessAudio is the longest input WAV Process takes: 48 MiB, about 4.5 minutes of
	// 44.1 kHz stereo 16-bit audio.
	MaxProcessAudio = 48 << 20
	// maxProcessBody is the body of POST process: that WAV and a reference clip as Base64
	// with the JSON around them (also the relay's limit on port 3000).
	maxProcessBody = 80 << 20
	// serverBodyLimit is max_request_body_bytes of the audio.cpp server config: it has to
	// hold one process request (the largest body the platform sends it).
	serverBodyLimit = 96 << 20
)

// audioTask is true for a model that takes audio in (vc, sep): it has no prompt, no voice
// list, and runs through Process, not Speak.
func (m Model) audioTask() bool {
	t := m.task()
	return t == "vc" || t == "sep"
}

// needsReference is true for a voice conversion model that converts to the voice of a
// reference clip (every vc family but RVC, whose targets are its own voice ids and voice
// checkpoints).
func (m Model) needsReference() bool {
	return m.task() == "vc" && m.Family != "rvc"
}

// inputRate is the sample rate a model wants its input at, 0 when it takes any (it resamples
// itself, or its docs list no rate and the file goes in as it is).
func (m Model) inputRate() int {
	switch m.Family {
	case "htdemucs", "htdemucs_6stems", "bs_roformer", "mel_band_roformer", "dbs":
		return 44100
	case "tone_color_vc":
		// Its server answers HTTP 500 "Tone Color VC resampling requires libsoxr or 22050 Hz
		// input" for any other rate (the pinned Windows build has no libsoxr; checked on a real
		// run, 2026-12-07), for the clip to convert and for the reference alike.
		return 22050
	}
	return 0
}

// ProcessRequest is one audio task run.
type ProcessRequest struct {
	Model string
	// Audio is the input WAV (16-bit PCM): the speech to convert (vc) or the mixture (sep).
	Audio []byte
	// Reference is the target voice of a voice conversion, a WAV of at most MaxReference
	// bytes; ReferenceText its transcript, sent only to a model that takes one.
	Reference     []byte
	ReferenceText string
	// Options are the model's request options (Model.Options).
	Options map[string]any
}

// ProcessFile is one WAV an audio task made: a converted voice, or one stem.
type ProcessFile struct {
	Name    string // converted, vocals, drums ...
	WAV     []byte
	Seconds float64
}

// ProcessOutput is what a run made.
type ProcessOutput struct {
	Model Model
	Files []ProcessFile
	// Options are the checked options the run used.
	Options map[string]any
}

// Process runs a voice conversion or separation model on a WAV and returns the WAVs it made.
// It has Speak's discipline: one run at a time (ErrBusy), Cancel stops it (the run is
// offline, so the server is stopped; the next run starts it again), a request the platform
// can refuse before the server is started is a RequestError.
func (s *Server) Process(ctx context.Context, r ProcessRequest) (ProcessOutput, error) {
	m, ok := s.modelByID(r.Model)
	if !ok {
		return ProcessOutput{}, fmt.Errorf("%q is not an audio.cpp model this version knows", r.Model)
	}
	if !m.audioTask() {
		return ProcessOutput{}, refuse("%q is a %s model: it takes text, not audio (POST speech)", m.ID, m.task())
	}
	audio, err := m.prepareInput(r.Audio)
	if err != nil {
		return ProcessOutput{}, err
	}
	if err := m.checkReference(r.Reference); err != nil {
		return ProcessOutput{}, err
	}
	if r.Reference, err = m.prepareReference(r.Reference); err != nil {
		return ProcessOutput{}, err
	}
	opts, err := m.processOptions(r.Options)
	if err != nil {
		return ProcessOutput{}, err
	}
	run := m
	var route string
	run.ID, route = m.seedVCRun(opts)
	body := processBody(run, audio, r, opts)

	s.mu.Lock()
	if s.gen != nil {
		s.mu.Unlock()
		return ProcessOutput{}, ErrBusy
	}
	gctx, cancel := context.WithCancel(ctx)
	g := &generation{cancel: cancel, settled: make(chan struct{})}
	s.gen = g
	s.mu.Unlock()
	defer func() {
		cancel()
		s.mu.Lock()
		s.gen = nil
		s.mu.Unlock()
		close(g.settled)
	}()

	base, err := s.ensure(gctx)
	if err != nil {
		if gctx.Err() != nil {
			return ProcessOutput{}, ErrCancelled
		}
		return ProcessOutput{}, err
	}
	if route != "" {
		err = s.useRoute(gctx, base, run.ID, route)
	}
	var outs []namedWAV
	if err == nil {
		outs, err = s.runTask(gctx, base, body)
	}
	if gctx.Err() != nil {
		// An offline run is not cancelled by closing the request: stop the server.
		s.Stop()
		g.killed = true
		return ProcessOutput{}, ErrCancelled
	}
	if err != nil {
		return ProcessOutput{}, err
	}
	files, err := m.nameOutputs(outs)
	if err != nil {
		return ProcessOutput{}, err
	}
	return ProcessOutput{Model: m, Files: files, Options: opts}, nil
}

// prepareInput checks the input WAV and, for a model that wants one sample rate, converts it.
func (m Model) prepareInput(b []byte) ([]byte, error) {
	if len(b) == 0 {
		return nil, refuse("there is no audio to process")
	}
	if len(b) > MaxProcessAudio {
		return nil, refuse("the audio is %d MB: at most %d MB (about 4 minutes of stereo CD audio) is taken", len(b)>>20, MaxProcessAudio>>20)
	}
	w, err := readPCM16(b)
	if err != nil {
		return nil, refuse("the audio: %v", err)
	}
	if w.frames() == 0 {
		return nil, refuse("the audio has no samples")
	}
	if rate := m.inputRate(); rate > 0 {
		if w.Channels > 2 {
			return nil, refuse("%q takes mono or stereo audio, this has %d channels", m.ID, w.Channels)
		}
		if w.Rate != rate {
			return w.resampled(rate).bytes(), nil
		}
	}
	return b, nil
}

// checkReference refuses a reference clip a model does not take or a model that needs one
// and has none, and one that is not a WAV or is over what the server takes inline.
func (m Model) checkReference(ref []byte) error {
	switch {
	case len(ref) == 0 && m.needsReference():
		return refuse("%q converts speech to the voice of a reference clip: send one", m.ID)
	case len(ref) > 0 && !m.needsReference():
		return refuse("%q takes no reference clip", m.ID)
	case len(ref) == 0:
		return nil
	case len(ref) > MaxReference:
		return refuse("the reference clip is %d MB: audio.cpp takes at most 5 MB inline", len(ref)>>20)
	case len(ref) < 12 || string(ref[:4]) != "RIFF" || string(ref[8:12]) != "WAVE":
		return refuse("the reference clip is not a WAV file")
	}
	return nil
}

// prepareReference converts a reference clip to the rate the model wants its input at, when it
// wants one (Tone Color VC takes 22.05 kHz clips only). A clip that is not 16-bit PCM is refused
// then; every other model gets the clip as it is.
func (m Model) prepareReference(ref []byte) ([]byte, error) {
	rate := m.inputRate()
	if len(ref) == 0 || rate == 0 || m.task() != "vc" {
		return ref, nil
	}
	w, err := readPCM16(ref)
	if err != nil {
		return nil, refuse("the reference clip: %v", err)
	}
	if w.frames() == 0 {
		return nil, refuse("the reference clip has no samples")
	}
	if w.Rate != rate {
		return w.resampled(rate).bytes(), nil
	}
	return ref, nil
}

// processOptions checks the options like any other and refuses one that names a file on the
// computer the server runs on (RVC's voice_model_path): a browser may not point the server at
// a path.
func (m Model) processOptions(in map[string]any) (map[string]any, error) {
	opts, err := m.checkOptions(in)
	if err != nil {
		return nil, err
	}
	for _, o := range m.Options {
		if _, sent := opts[o.Name]; sent && (o.Type == "path" || o.Type == "file") {
			return nil, refuse("option %q is a path on the computer the server runs on: not accepted from a request", o.Name)
		}
	}
	return opts, nil
}

// processBody is the body of /v1/tasks/run for an audio task.
func processBody(m Model, audio []byte, r ProcessRequest, opts map[string]any) []byte {
	req := map[string]any{"audio_base64": base64.StdEncoding.EncodeToString(audio)}
	if len(r.Reference) > 0 {
		req["voice_ref"] = map[string]any{"type": "base64", "data": base64.StdEncoding.EncodeToString(r.Reference)}
		if t := strings.TrimSpace(r.ReferenceText); t != "" && m.ReferenceText != "" {
			req["reference_text"] = t
		}
	}
	if len(opts) > 0 {
		req["options"] = opts
	}
	b, _ := json.Marshal(map[string]any{"model": m.ID, "request": req})
	return b
}

// namedWAV is one audio output of a task result, as the server sent it.
type namedWAV struct {
	ID  string
	WAV []byte
}

// runTask posts a body to /v1/tasks/run and reads the audio outputs of the answer.
func (s *Server) runTask(ctx context.Context, base string, body []byte) ([]namedWAV, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, base+"/v1/tasks/run", bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := s.client().Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	b, err := io.ReadAll(io.LimitReader(resp.Body, 4*maxPCM+1))
	if err != nil {
		return nil, err
	}
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("the audio.cpp server answered HTTP %d: %s", resp.StatusCode, serverMessage(b))
	}
	if len(b) > 4*maxPCM {
		return nil, errors.New("the answer is longer than 2 GB")
	}
	return parseTaskAudio(b)
}

// serverMessage is the text of an error answer: its error.message, else the body's start.
func serverMessage(b []byte) string {
	var e struct {
		Error any `json:"error"`
	}
	if json.Unmarshal(b, &e) == nil {
		switch v := e.Error.(type) {
		case string:
			return v
		case map[string]any:
			if m, ok := v["message"].(string); ok && m != "" {
				return m
			}
		}
	}
	return strings.TrimSpace(string(head(b, 4096)))
}

// parseTaskAudio reads the WAVs of a task result: named_audio_outputs when it has them, else
// its one "audio" (the result object itself, or under "result"). A reply that is a WAV file
// is taken as one output.
func parseTaskAudio(b []byte) ([]namedWAV, error) {
	if len(b) >= 12 && string(b[:4]) == "RIFF" && string(b[8:12]) == "WAVE" {
		return []namedWAV{{WAV: b}}, nil
	}
	type result struct {
		Audio string `json:"audio"`
		Named []struct {
			ID    string `json:"id"`
			Audio string `json:"audio"`
		} `json:"named_audio_outputs"`
	}
	var res struct {
		result
		Result *result `json:"result"`
		Error  any     `json:"error"`
	}
	if err := json.Unmarshal(b, &res); err != nil {
		return nil, fmt.Errorf("the audio.cpp server's answer is not JSON: %s", head(b, 200))
	}
	if res.Error != nil {
		return nil, fmt.Errorf("the audio.cpp server: %s", serverMessage(b))
	}
	r := res.result
	if r.Audio == "" && len(r.Named) == 0 && res.Result != nil {
		r = *res.Result
	}
	dec := func(id, a string) (namedWAV, error) {
		if i := strings.Index(a, ","); strings.HasPrefix(a, "data:") && i > 0 {
			a = a[i+1:]
		}
		wav, err := base64.StdEncoding.DecodeString(a)
		if err != nil {
			return namedWAV{}, fmt.Errorf("the audio.cpp server's audio %q is not Base64: %w", id, err)
		}
		return namedWAV{ID: id, WAV: wav}, nil
	}
	var out []namedWAV
	for _, n := range r.Named {
		if n.Audio == "" {
			continue
		}
		o, err := dec(n.ID, n.Audio)
		if err != nil {
			return nil, err
		}
		out = append(out, o)
	}
	if len(out) == 0 && r.Audio != "" {
		o, err := dec("", r.Audio)
		if err != nil {
			return nil, err
		}
		out = append(out, o)
	}
	if len(out) == 0 {
		return nil, fmt.Errorf("the audio.cpp server's answer has no audio: %s", head(b, 300))
	}
	return out, nil
}

var stemUnsafe = regexp.MustCompile(`[^a-z0-9_-]+`)

// stemName is an output id as a file name part: lower case, no ".wav", letters, digits, _ and -.
func stemName(id string) string {
	s := strings.ToLower(strings.TrimSpace(id))
	s = strings.TrimSuffix(s, ".wav")
	s = strings.Trim(stemUnsafe.ReplaceAllString(s, "_"), "_")
	if len(s) > 40 {
		s = s[:40]
	}
	return s
}

// nameOutputs checks every WAV and gives each a unique name: the id the server gave it, or
// "converted" (vc) / "output" (sep) for an unnamed one.
func (m Model) nameOutputs(outs []namedWAV) ([]ProcessFile, error) {
	fallback := "output"
	if m.task() == "vc" {
		fallback = "converted"
	}
	seen := map[string]int{}
	var files []ProcessFile
	for i, o := range outs {
		secs, err := openai.CheckWav(o.WAV)
		if err != nil {
			return nil, fmt.Errorf("the audio.cpp server's WAV %d: %w", i+1, err)
		}
		name := stemName(o.ID)
		if name == "" {
			name = fallback
		}
		if n := seen[name]; n > 0 {
			seen[name]++
			name = fmt.Sprintf("%s_%d", name, n+1)
		} else {
			seen[name] = 1
		}
		files = append(files, ProcessFile{Name: name, WAV: o.WAV, Seconds: secs})
	}
	return files, nil
}

// ProcessResult is the answer of POST process. Files[].WAV is the path of the WAV relative
// to the install folder, like Result.Wav of speech; all of a run's files are in Folder.
type ProcessResult struct {
	Folder  string              `json:"folder"`
	Model   string              `json:"model"`
	Task    string              `json:"task"`
	Seconds float64             `json:"seconds"`
	Files   []ProcessResultFile `json:"files"`
}

// ProcessResultFile is one saved file of a ProcessResult.
type ProcessResultFile struct {
	Name    string  `json:"name"`
	WAV     string  `json:"wav"`
	Seconds float64 `json:"seconds"`
}

// SaveProcess saves a run under <root>/outputs in the layout of every other clip (one folder
// with a WAV, a waveform PNG and the metadata JSON for the main file: the converted voice,
// or the vocals, else the first stem) and puts the other stems into the same folder as
// <folder name>__<stem>.wav. If a stem cannot be written the folder is removed again.
func SaveProcess(root string, now time.Time, out ProcessOutput) (ProcessResult, error) {
	if len(out.Files) == 0 {
		return ProcessResult{}, errors.New("nothing to save")
	}
	main := 0
	for i, f := range out.Files {
		if f.Name == "vocals" {
			main = i
		}
	}
	names := make([]string, len(out.Files))
	for i, f := range out.Files {
		names[i] = f.Name
	}
	text := "voice conversion"
	if out.Model.task() == "sep" {
		text = "stem separation"
	}
	fields := []openai.Field{{Key: "endpoint", Value: "audiocpp/process"}, {Key: "model", Value: out.Model.ID},
		{Key: "task", Value: out.Model.task()}, {Key: "stems", Value: names}}
	if len(out.Options) > 0 {
		keys := make([]string, 0, len(out.Options))
		for k := range out.Options {
			keys = append(keys, k)
		}
		sort.Strings(keys)
		opts := make([]any, 0, len(keys))
		for _, k := range keys {
			opts = append(opts, map[string]any{k: out.Options[k]})
		}
		fields = append(fields, openai.Field{Key: "options", Value: opts})
	}
	saved, _, err := openai.SaveClipFieldsFrom(studioPage(out.Model), root, now, "audiocpp_proc_"+out.Model.ID, text, "", fields, out.Files[main].WAV)
	if err != nil {
		return ProcessResult{}, err
	}
	res := ProcessResult{Folder: saved.Folder, Model: out.Model.ID, Task: out.Model.task()}
	dir := filepath.Join(root, filepath.FromSlash(saved.Folder))
	base := path.Base(saved.Folder)
	for i, f := range out.Files {
		rel := saved.Wav
		if i != main {
			rel = saved.Folder + "/" + base + "__" + f.Name + ".wav"
			if err := os.WriteFile(filepath.Join(dir, base+"__"+f.Name+".wav"), f.WAV, 0o644); err != nil {
				_ = os.RemoveAll(dir)
				return ProcessResult{}, err
			}
		}
		res.Files = append(res.Files, ProcessResultFile{Name: f.Name, WAV: rel, Seconds: f.Seconds})
		if f.Seconds > res.Seconds {
			res.Seconds = f.Seconds
		}
	}
	return res, nil
}
