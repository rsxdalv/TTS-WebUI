package audiocpp

import (
	"bufio"
	"bytes"
	"context"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
	"github.com/rsxdalv/TTS-WebUI/core/internal/pausetags"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/espeak"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/openai"
	"github.com/rsxdalv/TTS-WebUI/core/internal/procs"
)

var (
	regMu    sync.Mutex
	registry = map[string]*Server{}
)

// ServerFor is the server of an install folder: one per folder, shared by everything in the
// process that asks for it.
func ServerFor(root paths.Root) *Server {
	regMu.Lock()
	defer regMu.Unlock()
	s := registry[root.Dir()]
	if s == nil {
		s = &Server{root: root}
		registry[root.Dir()] = s
	}
	return s
}

// ErrBusy is the answer to a generation asked while another one runs: the
// server has one slot.
var ErrBusy = errors.New("the audio.cpp server is busy with another generation")

// ErrCancelled is what a cancelled generation returns.
var ErrCancelled = errors.New("the generation was cancelled")

// Server supervises audiocpp_server. The first generation starts it, on a free loopback
// port, and one process serves every installed model; when the set of installed models
// changes it is restarted with a new config at the next generation. It is stopped before a
// model, the runtime or the platform is removed, and with the app; on Windows the job object
// also ends it when the launcher is killed. There is no idle stop. It runs one generation at
// a time: a second one gets ErrBusy.
type Server struct {
	root paths.Root

	mu     sync.Mutex
	proc   *procs.Proc
	port   int
	models string // the sorted ids the running config holds
	espeak string // the eSpeak folder the running server was started with, "" for none
	// routes is the route each Seed-VC entry of the running server last loaded (seedvc.go).
	routes map[string]string
	// gen is the running generation, nil when there is none.
	gen *generation
	// rates are the sample rates read from a first clip, by model id.
	rates map[string]int

	// ReadyTimeout and SettleTimeout default to 90 s and 8 s (tests shorten them).
	ReadyTimeout  time.Duration
	SettleTimeout time.Duration
	// Client replaces the HTTP client and Models the pinned model list (tests).
	Client *http.Client
	Models []Model
	// Engine is the audio.cpp the server is when it is not the pinned release (Options.Engine).
	Engine string
}

type generation struct {
	cancel  context.CancelFunc
	settled chan struct{}
	// killed is set by settle: true when the server did not go idle and was stopped.
	killed bool
}

// Info is the server's state.
type Info struct {
	Running bool     `json:"running"`
	Port    int      `json:"port,omitempty"`
	Pid     int      `json:"pid,omitempty"`
	Models  []string `json:"models"`
	Busy    bool     `json:"busy"`
}

// Info says whether the server is up and which models it serves.
func (s *Server) Info() Info {
	s.mu.Lock()
	defer s.mu.Unlock()
	in := Info{Models: []string{}, Busy: s.gen != nil}
	if s.proc != nil && s.proc.Running() {
		in.Running, in.Port, in.Pid = true, s.port, s.proc.Pid()
		if s.models != "" {
			in.Models = strings.Split(s.models, ",")
		}
	}
	return in
}

// Lines are the server's recent output lines.
func (s *Server) Lines() []string {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.proc == nil {
		return nil
	}
	return s.proc.Lines()
}

func (s *Server) platform() *Platform {
	return New(Options{Root: s.root, Models: s.Models, Engine: s.Engine})
}

func (s *Server) modelByID(id string) (Model, bool) {
	for _, m := range s.platform().models {
		if m.ID == id {
			return m, true
		}
	}
	return Model{}, false
}

func (s *Server) client() *http.Client {
	if s.Client != nil {
		return s.Client
	}
	return http.DefaultClient
}

// installedModels are the models whose files are all there and that the engine can run (magenta.go).
func (p *Platform) installedModels(ctx context.Context) []Model {
	var out []Model
	for _, m := range p.models {
		// A model the engine does not know is left out: its family would stop the server from starting.
		if p.EntryStatus(ctx, platform.Entry{Package: m.Package}).Installed && p.Runnable(m) {
			out = append(out, m)
		}
	}
	return out
}

type modelConf struct {
	ID          string         `json:"id"`
	Family      string         `json:"family"`
	Path        string         `json:"path"`
	Task        string         `json:"task"`
	Mode        string         `json:"mode"`
	LoadOptions map[string]any `json:"load_options,omitempty"`
	// SessionOptions are the options of the reusable session (audio.cpp: models[].session_options).
	SessionOptions map[string]any `json:"session_options,omitempty"`
	Preset         map[string]any `json:"default_voice_preset,omitempty"`
}

// config is the server.json for these models: loopback only, one model loaded at a time (a
// second model swaps the first out of memory), request bodies not logged, and each model in
// its own mode (Model.Mode).
func (p *Platform) config(models []Model, port int) ([]byte, error) {
	backend := "cpu"
	switch p.RowName() {
	case RowVulkan:
		backend = "vulkan"
	case RowCUDA:
		backend = "cuda"
	}
	threads := runtime.NumCPU() / 2
	if threads < 2 {
		threads = 2
	}
	if threads > 8 {
		threads = 8
	}
	conf := map[string]any{
		"host": "127.0.0.1", "port": port, "backend": backend, "threads": threads,
		"lazy_load": true, "max_loaded_models": 1, "log_request_body": false,
		// The whole JSON body of a request, Base64 included (audio.cpp's default is 2 GiB).
		// 1 MiB held a short reference clip but not a song: Process sends up to
		// MaxProcessAudio of WAV, and Speak takes a reference clip of up to MaxReference.
		"max_request_body_bytes": serverBodyLimit,
	}
	var ms []modelConf
	for _, m := range models {
		mc := modelConf{ID: m.ID, Family: m.Family, Path: filepath.ToSlash(filepath.Join(p.ModelDir(m), m.GGUF)),
			Task: m.serverTask(), Mode: m.mode(), LoadOptions: m.LoadOptions, SessionOptions: m.sessionOptions(backend)}
		for name, rel := range m.SessionFiles {
			if mc.SessionOptions == nil {
				mc.SessionOptions = map[string]any{}
			}
			mc.SessionOptions[name] = filepath.ToSlash(filepath.Join(p.ModelDir(m), filepath.FromSlash(rel)))
		}
		if m.DefaultVoice != "" {
			mc.Preset = map[string]any{"voice_id": m.DefaultVoice}
		}
		ms = append(ms, mc)
		if m.Family == seedVCFamily {
			singing := mc
			singing.ID, singing.Task = m.singingID(), "svc"
			ms = append(ms, singing)
		}
		if m.AlsoASR {
			mc.ID, mc.Task, mc.Mode, mc.Preset = m.asrID(), "asr", "offline", nil
			ms = append(ms, mc)
		}
	}
	conf["models"] = ms
	return json.MarshalIndent(conf, "", "  ")
}

func freePort() (int, error) {
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return 0, err
	}
	defer l.Close()
	return l.Addr().(*net.TCPAddr).Port, nil
}

// ensure starts the server (or restarts it when the installed models changed)
// and returns its base URL.
func (s *Server) ensure(ctx context.Context) (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	p := s.platform()
	if st := p.Status(ctx); !st.Ready {
		return "", errors.New("the audiocpp platform is not installed: " + st.Detail)
	}
	models := p.installedModels(ctx)
	if len(models) == 0 {
		return "", errors.New("no audio.cpp model is installed: install one from the Extensions page")
	}
	var ids []string
	for _, m := range models {
		ids = append(ids, m.ID)
	}
	key := strings.Join(ids, ",")
	// A reinstall can add eSpeak without changing the list of models, and the server only
	// reads its environment at start.
	env := espeakEnv(p, models)
	espeak := ""
	if len(env) > 0 {
		espeak = env[0]
	}
	if s.proc != nil && s.proc.Running() && s.models == key && s.espeak == espeak {
		return "http://127.0.0.1:" + strconv.Itoa(s.port), nil
	}
	if s.proc != nil && s.proc.Running() {
		_ = s.proc.Stop()
	}
	port, err := freePort()
	if err != nil {
		return "", err
	}
	conf, err := p.config(models, port)
	if err != nil {
		return "", err
	}
	if err := os.MkdirAll(p.ServerDir(), 0o755); err != nil {
		return "", err
	}
	confPath := filepath.Join(p.ServerDir(), "server.json")
	if err := os.WriteFile(confPath, conf, 0o644); err != nil {
		return "", err
	}
	var pl platform.Platform = p
	if len(env) > 0 {
		pl = p.WithEnv(env)
	}
	c, err := pl.Command(nil, []string{"server", "--config", confPath})
	if err != nil {
		return "", err
	}
	proc := &procs.Proc{}
	if err := proc.Start(context.Background(), c.Program, c.Args, c.Dir, c.Env); err != nil {
		return "", fmt.Errorf("starting the audio.cpp server: %w", err)
	}
	base := "http://127.0.0.1:" + strconv.Itoa(port)
	wait := s.ReadyTimeout
	if wait == 0 {
		wait = 90 * time.Second
	}
	deadline := time.Now().Add(wait)
	for {
		select {
		case <-proc.Done():
			return "", fmt.Errorf("the audio.cpp server exited at start (code %d): %s", proc.ExitCode(), tail(proc.Lines(), 4))
		case <-ctx.Done():
			_ = proc.Stop()
			return "", ctx.Err()
		case <-time.After(150 * time.Millisecond):
		}
		if s.healthy(ctx, base) {
			break
		}
		if time.Now().After(deadline) {
			_ = proc.Stop()
			return "", fmt.Errorf("the audio.cpp server did not answer within %s: %s", wait, tail(proc.Lines(), 4))
		}
	}
	s.proc, s.port, s.models, s.espeak, s.routes = proc, port, key, espeak, nil
	return base, nil
}

// espeakEnv is the environment of a server that holds a model phonemizing with eSpeak: the
// app's shared copy, or, for an install made before there was one, the copy in a model's own
// folder. One server holds every installed model, so one copy serves them all.
func espeakEnv(p *Platform, models []Model) []string {
	if !slices.ContainsFunc(models, func(m Model) bool { return m.Espeak }) {
		return nil
	}
	if env := p.espeak().Env(); env != nil {
		return env
	}
	for _, m := range models {
		dir := filepath.Join(p.ModelDir(m), espeak.Name)
		if _, err := os.Stat(filepath.Join(dir, "espeak-ng.dll")); err == nil {
			return espeak.EnvFor(dir)
		}
	}
	return nil
}

func tail(lines []string, n int) string {
	if len(lines) > n {
		lines = lines[len(lines)-n:]
	}
	return strings.Join(lines, " | ")
}

func (s *Server) healthy(ctx context.Context, base string) bool {
	rctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	req, _ := http.NewRequestWithContext(rctx, http.MethodGet, base+"/health", nil)
	resp, err := s.client().Do(req)
	if err != nil {
		return false
	}
	defer resp.Body.Close()
	return resp.StatusCode == http.StatusOK
}

// Stop stops the server (a no-op when it is not running). Removing a model or
// the platform calls it first: a running server holds the files open.
func (s *Server) Stop() {
	s.mu.Lock()
	proc := s.proc
	s.proc, s.models = nil, ""
	s.mu.Unlock()
	if proc != nil {
		_ = proc.Stop()
	}
}

// SpeakRequest is one generation.
type SpeakRequest struct {
	Model string // a Model.ID
	Input string
	Voice string // "" = the model's default
	// Reference is a WAV of the voice to clone (at most 5 MiB: the server's limit for an
	// inline reference). It replaces Voice. ReferenceText is its transcript: sent only to a
	// model that takes it (Model.ReferenceText), because the others refuse the request.
	Reference     []byte
	ReferenceText string
	// Audio is a WAV the model plays along with, for a music model that listens (Model.accompanies:
	// Magenta RealTime 3); Reference is then its style clip, not a voice. At most MaxProcessAudio.
	Audio []byte
	// Options are the request options of the model (Model.Options): duration_sec, seed ... for
	// a sound or music model, instruct, guidance_scale ... for a speech model. A model whose
	// spec lists none takes none; a required one must be here (checkOptions).
	Options map[string]any
}

// MaxReference is what the audio.cpp server takes as an inline reference clip.
const MaxReference = 5 << 20

// extra are the request fields a speech request adds to /v1/audio/speech beyond model, input
// and voice: the reference clip and its transcript, and the model's request options, which
// the server's speech route takes as the `options` object (api.md: "Model-specific controls
// belong in options"). opts are the options checkOptions let through.
func (r SpeakRequest) extra(m Model, opts map[string]any) map[string]any {
	var x map[string]any
	if len(r.Reference) > 0 {
		x = map[string]any{"voice_ref": map[string]any{"type": "base64", "data": base64.StdEncoding.EncodeToString(r.Reference)}}
		if t := strings.TrimSpace(r.ReferenceText); t != "" && m.ReferenceText != "" {
			x["reference_text"] = t
		}
	}
	if len(opts) > 0 {
		if x == nil {
			x = map[string]any{}
		}
		x["options"] = opts
	}
	return x
}

// hasOption says whether the model's spec lists the request option.
func (m Model) hasOption(name string) bool {
	for _, o := range m.Options {
		if o.Name == name {
			return true
		}
	}
	return false
}

// foldReferenceText moves an option named reference_text out of the request options: it is
// the transcript of the reference clip, which has its own field (the server takes it at the
// top of the request, not in options). An explicit ReferenceText wins.
func (r *SpeakRequest) foldReferenceText(opts map[string]any) map[string]any {
	v, ok := opts["reference_text"]
	if !ok {
		return opts
	}
	if t, isText := v.(string); isText && strings.TrimSpace(r.ReferenceText) == "" {
		r.ReferenceText = t
	}
	out := make(map[string]any, len(opts))
	for k, o := range opts {
		if k != "reference_text" {
			out[k] = o
		}
	}
	return out
}

// Clip is the audio of a finished generation.
type Clip struct {
	WAV     []byte
	Seconds float64
	Model   Model
	Voice   string
}

const maxPCM = 512 << 20

var speakerLine = regexp.MustCompile(`(?m)^\s*Speaker\s*\d+\s*:\s*\S`)

// checkScript refuses, before the model loads, a text the model cannot read: VibeVoice takes a
// conversation of "Speaker N: ..." lines and its server rejects plain text only after loading 3 GB.
func (m Model) checkScript(text string) error {
	if m.Family == "vibevoice" && !speakerLine.MatchString(text) {
		return refuse("%q takes a script of lines like \"Speaker 1: Hello there.\" (up to four speakers), not plain text", m.ID)
	}
	return nil
}

// streamingOptions adds what a streamed run needs. VoxCPM2 retries bad takes by default and
// its server refuses to stream with that on.
func (m Model) streamingOptions(opts map[string]any) map[string]any {
	if m.Family != "voxcpm2" || m.mode() != "streaming" {
		return opts
	}
	return withFields(opts, map[string]any{"retry_badcase": false})
}

// Speak generates one clip. A streaming model is asked for a streamed answer (SSE) and the
// PCM is collected; an offline one is asked for the whole WAV. Cancel works by cancelling
// the request's context, which closes the request; settle then makes sure the server
// stopped working on it.
func (s *Server) Speak(ctx context.Context, r SpeakRequest) (Clip, error) {
	m, ok := s.modelByID(r.Model)
	if !ok {
		return Clip{}, fmt.Errorf("%q is not an audio.cpp model this version knows", r.Model)
	}
	if m.audioTask() {
		return Clip{}, refuse("%q is a %s model: it takes audio, not text (POST process)", m.ID, m.task())
	}
	if m.task() == "asr" {
		return Clip{}, refuse("%q transcribes speech: it takes audio, not text (POST transcribe)", m.ID)
	}
	if note := s.platform().EngineNote(m); note != "" {
		return Clip{}, refuse("%s", note)
	}
	if strings.TrimSpace(r.Input) == "" && !m.accompanies() {
		return Clip{}, errors.New("the text is empty")
	}
	if err := m.checkAccompaniment(r); err != nil {
		return Clip{}, err
	}
	parts, err := m.speechParts(r.Input)
	if err != nil {
		return Clip{}, err
	}
	in := r.Options
	if t := strings.TrimSpace(r.ReferenceText); t != "" && m.hasOption("reference_text") && in["reference_text"] == nil {
		// The transcript has its own field; the spec lists it as an option, which may be required.
		in = withFields(in, map[string]any{"reference_text": t})
	}
	opts, err := m.checkOptions(in)
	if err != nil {
		return Clip{}, err
	}
	opts = m.streamingOptions(r.foldReferenceText(opts))
	if m.task() != "tts" && (r.Voice != "" || (len(r.Reference) > 0 && !m.accompanies())) {
		return Clip{}, refuse("%q makes %s from a prompt: it takes no voice or reference clip", m.ID, m.taskWords())
	}
	voice := r.Voice
	if voice == "" {
		voice = m.DefaultVoice
	}
	if len(r.Reference) > 0 {
		if len(r.Reference) > MaxReference {
			return Clip{}, fmt.Errorf("the reference clip is %d MB: audio.cpp takes at most 5 MB inline", len(r.Reference)>>20)
		}
		if len(r.Reference) < 12 || string(r.Reference[:4]) != "RIFF" || string(r.Reference[8:12]) != "WAVE" {
			return Clip{}, errors.New("the reference clip is not a WAV file")
		}
		voice = "" // a reference replaces the model's own voice
	}
	switch {
	case len(r.Reference) > 0: // the reference is the voice
	case len(m.Voices) == 0 && voice != "":
		return Clip{}, fmt.Errorf("%q has no built-in voices (the audio.cpp spec lists none): leave the voice empty", m.ID)
	case len(m.Voices) > 0 && !m.HasVoice(voice):
		return Clip{}, fmt.Errorf("%q has no voice %q (it has %s)", m.ID, voice, strings.Join(m.Voices, ", "))
	}
	s.mu.Lock()
	if s.gen != nil {
		s.mu.Unlock()
		return Clip{}, ErrBusy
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
			return Clip{}, ErrCancelled
		}
		return Clip{}, err
	}
	if m.task() != "tts" {
		wav, err := s.generate(gctx, base, m, r.Input, opts, r.Audio, r.Reference)
		if gctx.Err() != nil {
			// An offline run is not cancelled by closing the request: stop the server (the
			// next generation starts it again) rather than wait for the run to finish.
			s.Stop()
			g.killed = true
			return Clip{}, ErrCancelled
		}
		if err != nil {
			return Clip{}, err
		}
		secs, err := openai.CheckWav(wav)
		if err != nil {
			return Clip{}, fmt.Errorf("the audio.cpp server's WAV: %w", err)
		}
		return Clip{WAV: wav, Seconds: secs, Model: m}, nil
	}
	rate := m.rate()
	x := r.extra(m, opts)
	var spoken [][]byte // the PCM of each stretch of text
	for _, p := range parts {
		if p.Text == "" {
			continue
		}
		var b []byte
		if m.mode() == "offline" {
			b, rate, err = s.whole(gctx, base, m, voice, p.Text, x)
		} else {
			b, err = s.stream(gctx, base, m, voice, p.Text, x)
		}
		if err == nil && len(b) == 0 {
			err = errors.New("the audio.cpp server returned no audio")
		}
		if err != nil || gctx.Err() != nil {
			break
		}
		spoken = append(spoken, b)
	}
	if m.mode() != "offline" && err == nil && m.SampleRate == 0 && gctx.Err() == nil {
		rate = s.rateOf(gctx, base, m, voice, x)
	}
	if gctx.Err() != nil {
		// The client side of the stream is closed: the server stops within an event
		// or two. Check that it did, and stop it when it did not.
		g.killed = s.settle(base)
		return Clip{}, ErrCancelled
	}
	if err != nil {
		return Clip{}, err
	}
	pcm, err := joinPCM(parts, spoken, rate)
	if err != nil {
		return Clip{}, err
	}
	return Clip{WAV: pcmWAV(pcm, rate), Seconds: float64(len(pcm)) / 2 / float64(rate), Model: m, Voice: voiceLabel(voice, r)}, nil
}

// speechParts is the text as it is generated: cut at its [pause:500] tags for a
// text-to-speech model (package pausetags), else whole. A sound or music model
// takes a prompt, not speech, and gets it as written.
func (m Model) speechParts(text string) ([]pausetags.Part, error) {
	if m.task() == "tts" {
		parts, tagged, err := pausetags.Split(text)
		switch {
		case err != nil:
			return nil, refuse("%s", err)
		case tagged && !pausetags.HasText(parts):
			return nil, refuse("the text has pause tags and nothing to speak")
		case tagged:
			for _, p := range parts {
				if p.Text == "" {
					continue
				}
				if err := m.checkScript(p.Text); err != nil {
					return nil, refuse("%s. Each stretch between pause tags needs its own speaker label", err)
				}
			}
			return parts, nil
		}
	}
	if err := m.checkScript(text); err != nil {
		return nil, err
	}
	return []pausetags.Part{{Text: text}}, nil
}

// joinPCM puts the silences of parts between the 16-bit mono audio of its stretches.
func joinPCM(parts []pausetags.Part, spoken [][]byte, rate int) ([]byte, error) {
	size := 0
	for _, b := range spoken {
		size += len(b)
	}
	for _, p := range parts {
		if p.Text == "" {
			size += 2 * pausetags.Frames(rate, p.Pause)
		}
	}
	if size > maxPCM {
		return nil, errors.New("the clip is longer than 512 MB of audio")
	}
	out := make([]byte, 0, size)
	for _, p := range parts {
		if p.Text == "" {
			out = append(out, make([]byte, 2*pausetags.Frames(rate, p.Pause))...)
			continue
		}
		out = append(out, spoken[0]...)
		spoken = spoken[1:]
	}
	return out, nil
}

// voiceLabel is what the saved clip says about its voice.
func voiceLabel(voice string, r SpeakRequest) string {
	if len(r.Reference) > 0 {
		return "reference clip"
	}
	return voice
}

// withFields is a with b added.
func withFields(a, b map[string]any) map[string]any {
	out := map[string]any{}
	for k, v := range a {
		out[k] = v
	}
	for k, v := range b {
		out[k] = v
	}
	return out
}

// speechBody is the request body of /v1/audio/speech; the voice is left out for a
// model that has none.
func speechBody(m Model, voice, input string, extra map[string]any) []byte {
	b := map[string]any{"model": m.ID, "input": input}
	if voice != "" {
		b["voice"] = voice
	}
	for k, v := range extra {
		b[k] = v
	}
	out, _ := json.Marshal(b)
	return out
}

// whole asks for the whole clip as a WAV (a model in offline mode has no stream) and
// returns its PCM and the rate in its header. Closing the request does not stop an
// offline run: Speak's settle step stops the server when it does not go idle.
func (s *Server) whole(ctx context.Context, base string, m Model, voice, input string, extra map[string]any) ([]byte, int, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, base+"/v1/audio/speech",
		bytes.NewReader(speechBody(m, voice, input, withFields(extra, map[string]any{"response_format": "wav"}))))
	if err != nil {
		return nil, 0, err
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := s.client().Do(req)
	if err != nil {
		return nil, 0, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		b, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		return nil, 0, fmt.Errorf("the audio.cpp server answered HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(b)))
	}
	wav, err := io.ReadAll(io.LimitReader(resp.Body, maxPCM+1))
	if err != nil {
		return nil, 0, err
	}
	if len(wav) > maxPCM {
		return nil, 0, errors.New("the clip is longer than 512 MB of audio")
	}
	pcm, rate, err := parseWAV(wav)
	if err != nil {
		return nil, 0, fmt.Errorf("the audio.cpp server's WAV: %w", err)
	}
	return pcm, rate, nil
}

// parseWAV returns the PCM of a 16-bit WAV as mono and its sample rate. A clip with more
// channels (VieNeu answers 16-bit stereo at 48 kHz, the two channels equal but for dither)
// is averaged down to one.
func parseWAV(b []byte) ([]byte, int, error) {
	if len(b) < 12 || string(b[:4]) != "RIFF" || string(b[8:12]) != "WAVE" {
		return nil, 0, errors.New("not a WAV file")
	}
	rate, bits, ch := 0, 0, 0
	for i := 12; i+8 <= len(b); {
		id, n := string(b[i:i+4]), int(binary.LittleEndian.Uint32(b[i+4:i+8]))
		body := b[i+8:]
		if n > len(body) {
			n = len(body)
		}
		switch id {
		case "fmt ":
			if n < 16 {
				return nil, 0, errors.New("a short fmt chunk")
			}
			ch = int(binary.LittleEndian.Uint16(body[2:4]))
			rate = int(binary.LittleEndian.Uint32(body[4:8]))
			bits = int(binary.LittleEndian.Uint16(body[14:16]))
		case "data":
			if rate == 0 {
				return nil, 0, errors.New("data before fmt")
			}
			if bits != 16 || ch < 1 {
				return nil, 0, fmt.Errorf("%d-bit %d-channel audio: only 16-bit is handled", bits, ch)
			}
			return downmix16(body[:n], ch), rate, nil
		}
		i += 8 + n + n%2
	}
	return nil, 0, errors.New("no data chunk")
}

// downmix16 averages the channels of interleaved 16-bit little-endian PCM into one; mono
// is returned as is. A trailing partial frame is dropped.
func downmix16(pcm []byte, ch int) []byte {
	if ch == 1 {
		return pcm
	}
	frames := len(pcm) / (2 * ch)
	out := make([]byte, 2*frames)
	for i := 0; i < frames; i++ {
		sum := 0
		for c := 0; c < ch; c++ {
			sum += int(int16(binary.LittleEndian.Uint16(pcm[2*(i*ch+c):])))
		}
		binary.LittleEndian.PutUint16(out[2*i:], uint16(int16(sum/ch)))
	}
	return out
}

// rateOf is the sample rate of a streaming model whose rate is not pinned (no model spec
// states one): the stream carries bare PCM, so the first time such a model is used a
// one-word clip is asked for as a WAV and its header is read. The answer is kept for the
// life of the process; if that fails it is 24000. A rate cannot just be assumed: Piper
// Lessac (an offline model, whose rate whole reads from its WAV) is 22050 Hz and would play
// too fast at 24000.
func (s *Server) rateOf(ctx context.Context, base string, m Model, voice string, extra map[string]any) int {
	s.mu.Lock()
	if r, ok := s.rates[m.ID]; ok {
		s.mu.Unlock()
		return r
	}
	s.mu.Unlock()
	_, rate, err := s.whole(ctx, base, m, voice, "Hello.", extra)
	if err != nil || rate <= 0 {
		return m.rate() // 24000: what every model checked so far streams
	}
	s.mu.Lock()
	if s.rates == nil {
		s.rates = map[string]int{}
	}
	s.rates[m.ID] = rate
	s.mu.Unlock()
	return rate
}

func (m Model) rate() int {
	if m.SampleRate > 0 {
		return m.SampleRate
	}
	return 24000
}

func (s *Server) stream(ctx context.Context, base string, m Model, voice, input string, extra map[string]any) ([]byte, error) {
	body := speechBody(m, voice, input, withFields(extra, map[string]any{"response_format": "pcm", "stream_format": "sse"}))
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, base+"/v1/audio/speech", bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "text/event-stream")
	resp, err := s.client().Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		b, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		return nil, fmt.Errorf("the audio.cpp server answered HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(b)))
	}
	var pcm []byte
	sc := bufio.NewScanner(resp.Body)
	sc.Buffer(make([]byte, 64<<10), 8<<20)
	for sc.Scan() {
		line := sc.Text()
		if !strings.HasPrefix(line, "data: ") {
			continue
		}
		data := strings.TrimPrefix(line, "data: ")
		if data == "[DONE]" {
			break
		}
		var ev struct {
			Type  string `json:"type"`
			Audio string `json:"audio"`
			Error struct {
				Message string `json:"message"`
			} `json:"error"`
		}
		if json.Unmarshal([]byte(data), &ev) != nil {
			continue
		}
		switch ev.Type {
		case "error":
			return nil, fmt.Errorf("the audio.cpp server: %s", ev.Error.Message)
		case "speech.audio.delta":
			b, err := base64.StdEncoding.DecodeString(ev.Audio)
			if err != nil {
				return nil, fmt.Errorf("a bad audio event: %w", err)
			}
			if len(pcm)+len(b) > maxPCM {
				return nil, errors.New("the clip is longer than 512 MB of audio")
			}
			pcm = append(pcm, b...)
		}
	}
	if err := sc.Err(); err != nil {
		return nil, err
	}
	return pcm, nil
}

// settle checks, after a cancelled generation, that the server went back to idle, and stops
// it if it is still busy after SettleTimeout (the next generation starts it again). It
// reports whether it had to stop it. Measured against audiocpp_server v0.9.6 (CPU build,
// Windows), not read from its docs:
//
//   - Streaming mode, SSE request, client closes: the run stops; the next short request is
//     answered in about a second.
//   - Offline mode, plain request, client closes: the run is not cancelled. It finishes on
//     its own and the server answers nothing else until then, so stopping the process is the
//     only cancel.
//   - GET /health and GET /v1/models answer at once while busy, so they say nothing about
//     it. A request with busy_timeout_ms does: 503 server_busy.
//
// The stop has only been tried against a fake server, and cancel was not tried with Kokoro.
func (s *Server) settle(base string) (killed bool) {
	limit := s.SettleTimeout
	if limit == 0 {
		limit = 8 * time.Second
	}
	deadline := time.Now().Add(limit)
	for time.Now().Before(deadline) {
		if s.idle(base) {
			return false
		}
		time.Sleep(250 * time.Millisecond)
	}
	s.Stop()
	return true
}

// idle asks the first of the served models for a one-word clip, with its default voice, no
// reference clip and busy_timeout_ms 1000. 200 means the server was free; 503, like any
// other failure, counts as still busy.
func (s *Server) idle(base string) bool {
	s.mu.Lock()
	var served []string
	if s.models != "" {
		served = strings.Split(s.models, ",")
	}
	s.mu.Unlock()
	// The probe is a speech request, so it needs a text-to-speech model; a gen model is
	// stopped by Speak itself and never settles here.
	var m Model
	found := false
	for _, id := range served {
		if c, ok := s.modelByID(id); ok && c.task() == "tts" {
			m, found = c, true
			break
		}
	}
	if !found {
		return true
	}
	extra := map[string]any{"response_format": "pcm", "stream_format": "sse", "busy_timeout_ms": 1000}
	if m.mode() == "offline" {
		extra = map[string]any{"response_format": "wav", "busy_timeout_ms": 1000}
	}
	body := speechBody(m, m.DefaultVoice, "ok", extra)
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	req, _ := http.NewRequestWithContext(ctx, http.MethodPost, base+"/v1/audio/speech", bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	resp, err := s.client().Do(req)
	if err != nil {
		return false
	}
	defer resp.Body.Close()
	_, _ = io.Copy(io.Discard, resp.Body)
	return resp.StatusCode == http.StatusOK
}

// CancelResult is what a cancel did.
type CancelResult struct {
	Cancelled bool `json:"cancelled"`
	// ServerStopped is true when the stream's close did not stop the run and the
	// server process was stopped instead.
	ServerStopped bool `json:"server_stopped"`
}

// Cancel stops the running generation and waits until the server is idle again
// (or stopped). With nothing running it says so.
func (s *Server) Cancel() CancelResult {
	s.mu.Lock()
	g := s.gen
	s.mu.Unlock()
	if g == nil {
		return CancelResult{}
	}
	g.cancel()
	<-g.settled
	return CancelResult{Cancelled: true, ServerStopped: g.killed}
}

// pcmWAV wraps 16-bit mono little-endian PCM in a WAV header.
func pcmWAV(pcm []byte, rate int) []byte {
	var b bytes.Buffer
	b.WriteString("RIFF")
	binary.Write(&b, binary.LittleEndian, uint32(36+len(pcm)))
	b.WriteString("WAVEfmt ")
	binary.Write(&b, binary.LittleEndian, uint32(16))
	binary.Write(&b, binary.LittleEndian, uint16(1)) // PCM
	binary.Write(&b, binary.LittleEndian, uint16(1)) // mono
	binary.Write(&b, binary.LittleEndian, uint32(rate))
	binary.Write(&b, binary.LittleEndian, uint32(rate*2))
	binary.Write(&b, binary.LittleEndian, uint16(2))
	binary.Write(&b, binary.LittleEndian, uint16(16))
	b.WriteString("data")
	binary.Write(&b, binary.LittleEndian, uint32(len(pcm)))
	b.Write(pcm)
	return b.Bytes()
}
