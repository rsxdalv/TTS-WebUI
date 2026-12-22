package audiocpp

// Speech to text: the asr task, audio in and text out.
//
// What audio.cpp v0.9.6 says about it (docs/asr.md, docs/models/<family>.md,
// app/server/server_protocol.cpp and runtime.cpp, app/cli/request.cpp):
//
//   - The server entry's "task" is "asr". A speech model whose family also transcribes gets a
//     second entry with the same files (Model.asrID).
//   - POST /v1/tasks/run {"model", "request": {"audio_base64", "options"}} is the one route that
//     takes inline audio and options. It answers {text, language?, segments?, speaker_turns?,
//     words?}; offsets are samples of the audio that was sent and the answer has no rate.
//   - The server does not resample and the pinned builds have no libsoxr, so some families fail
//     on anything but 16 kHz: every recording is sent as 16 kHz mono.
//   - Families disagree on how a language is written (languageFor), and a few need an option
//     to transcribe at all or to run without files the release does not ship (transcribeDefaults).
//
// Not verified against a real server: all of the above was read from the docs and the C++
// source and run only against the fake server of the tests. No speech-to-text model has run.

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"regexp"
	"sort"
	"strings"
	"unicode"
)

// asrRate is the sample rate every recording is sent at.
const asrRate = 16000

// TranscribeRequest is one speech-to-text run.
type TranscribeRequest struct {
	// Model is the id of an asr model, or of a speech model whose family also transcribes.
	Model string
	// Audio is the recording, a 16-bit PCM WAV.
	Audio []byte
	// Language is the spoken language as an ISO 639 code ("en"), or "". It is written the way
	// the model wants it, and ignored by a model that takes no language. An option named
	// "language" wins.
	Language string
	// Options are the model's request options (Model.Options).
	Options map[string]any
}

// Span is a timed piece of a transcript, in seconds.
type Span struct {
	Start   float64 `json:"start"`
	End     float64 `json:"end"`
	Text    string  `json:"text"`
	Speaker string  `json:"speaker,omitempty"`
}

// Transcript is what a run heard. It is also the answer of POST transcribe.
type Transcript struct {
	Model    string `json:"model"`
	Text     string `json:"text"`
	Language string `json:"language,omitempty"`
	// Seconds is the length of the recording.
	Seconds float64 `json:"seconds"`
	// Segments and Words are there when the model times its output.
	Segments []Span `json:"segments,omitempty"`
	Words    []Span `json:"words,omitempty"`
}

// Transcribes is true for a model that turns speech into text.
func (m Model) Transcribes() bool { return m.task() == "asr" || m.AlsoASR }

// asrID is the id of the model's asr entry in the server config: the model's own, or for a
// speech model that also transcribes a second one.
func (m Model) asrID() string {
	if m.AlsoASR {
		return m.ID + "-asr"
	}
	return m.ID
}

// minSeconds is the shortest recording a model takes.
func (m Model) minSeconds() float64 {
	if m.Family == "audio_flamingo" {
		return 1
	}
	return 0
}

// maxSeconds is the longest recording a model hears, 0 for no limit of its own: past it
// Whistle fails and SAMSONE silently drops the rest.
func (m Model) maxSeconds() int {
	switch m.Family {
	case "whistle_asr", "samsone":
		return 30
	}
	return 0
}

// transcribeModel is the model an id of a transcribe request means: the model's id or its
// asrID.
func (s *Server) transcribeModel(id string) (Model, bool) {
	if m, ok := s.modelByID(id); ok {
		return m, true
	}
	if base, cut := strings.CutSuffix(id, "-asr"); cut {
		if m, ok := s.modelByID(base); ok && m.AlsoASR {
			return m, true
		}
	}
	return Model{}, false
}

// Transcribe turns a recording into text. It has Speak's discipline: one run at a time
// (ErrBusy), Cancel stops it (the run is offline, so the server is stopped), and a request the
// platform can refuse before the server is started is a RequestError.
func (s *Server) Transcribe(ctx context.Context, r TranscribeRequest) (Transcript, error) {
	m, ok := s.transcribeModel(r.Model)
	if !ok {
		return Transcript{}, refuse("%q is not an audio.cpp model this version knows", r.Model)
	}
	if !m.Transcribes() {
		return Transcript{}, refuse("%q is a %s model: it does not turn speech into text", m.ID, m.task())
	}
	wav, seconds, err := m.speechInput(r.Audio)
	if err != nil {
		return Transcript{}, err
	}
	opts, err := m.checkOptions(r.Options)
	if err != nil {
		return Transcript{}, err
	}
	opts = m.transcribeDefaults(opts, r.Language, seconds)
	req := map[string]any{"audio_base64": base64.StdEncoding.EncodeToString(wav)}
	if len(opts) > 0 {
		req["options"] = opts
	}
	body, err := json.Marshal(map[string]any{"model": m.asrID(), "request": req})
	if err != nil {
		return Transcript{}, err
	}

	s.mu.Lock()
	if s.gen != nil {
		s.mu.Unlock()
		return Transcript{}, ErrBusy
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
			return Transcript{}, ErrCancelled
		}
		return Transcript{}, err
	}
	answer, err := s.postTask(gctx, base, body)
	if gctx.Err() != nil {
		// An offline run is not cancelled by closing the request: stop the server.
		s.Stop()
		g.killed = true
		return Transcript{}, ErrCancelled
	}
	if err != nil {
		return Transcript{}, err
	}
	t, err := m.parseTranscript(answer)
	if err != nil {
		return Transcript{}, err
	}
	t.Model, t.Seconds = m.ID, seconds
	return t, nil
}

// speechInput is the recording as the model gets it: 16 kHz mono, and its length.
func (m Model) speechInput(b []byte) ([]byte, float64, error) {
	if len(b) == 0 {
		return nil, 0, refuse("there is no audio to transcribe")
	}
	if len(b) > MaxProcessAudio {
		return nil, 0, refuse("the audio is %d MB: at most %d MB (about 25 minutes of 16 kHz mono) is taken", len(b)>>20, MaxProcessAudio>>20)
	}
	w, err := readPCM16(b)
	if err != nil {
		return nil, 0, refuse("the audio: %v", err)
	}
	if w.frames() == 0 {
		return nil, 0, refuse("the audio has no samples")
	}
	w = w.mono().resampled(asrRate)
	seconds := float64(w.frames()) / asrRate
	if seconds < m.minSeconds() {
		return nil, 0, refuse("%q takes at least %.0f second of audio", m.ID, m.minSeconds())
	}
	if limit := m.maxSeconds(); limit > 0 && seconds > float64(limit)+0.05 {
		return nil, 0, refuse("%q hears at most %d seconds, this recording is %.0f: cut it", m.ID, limit, seconds)
	}
	return w.bytes(), seconds, nil
}

// mono is the average of the channels.
func (w pcm16) mono() pcm16 {
	if w.Channels <= 1 {
		return w
	}
	out := make([]int16, w.frames())
	for i := range out {
		sum := 0
		for c := 0; c < w.Channels; c++ {
			sum += int(w.Samples[i*w.Channels+c])
		}
		out[i] = int16(sum / w.Channels)
	}
	return pcm16{Rate: w.Rate, Channels: 1, Samples: out}
}

// transcribeDefaults adds what a family needs and the request left open. opts are checked.
func (m Model) transcribeDefaults(opts map[string]any, language string, seconds float64) map[string]any {
	out := withFields(opts, nil)
	if m.hasOption("language") {
		if v, ok := out["language"].(string); ok && v != "" {
			language = v
		}
		if v := languageFor(m.Family, language); v != "" {
			out["language"] = v
		} else {
			delete(out, "language")
		}
	}
	if v, ok := out["target_language"].(string); ok {
		switch m.Family {
		case "owsm", "owsm_ctc":
			out["target_language"] = languageFor(m.Family, v)
		case "nemotron_transcribe": // it wants the English name
			if l, known := languages[strings.ToLower(v)]; known {
				out["target_language"] = l.name
			}
		}
	}
	switch m.Family {
	case "firered_audio", "ming3_audio":
		// They stop after about 300 tokens by default and cannot cut a recording into pieces.
		if _, set := out["max_tokens"]; !set && m.hasOption("max_tokens") {
			out["max_tokens"] = max(512, int(8*seconds))
		}
	case "kroko_asr":
		// Hotwords work with beam search only.
		if v, _ := out["hotwords"].(string); v != "" && out["decoding_method"] == nil && m.hasOption("decoding_method") {
			out["decoding_method"] = "modified_beam_search"
		}
	case "sense_asr":
		// Its default ("auto") runs a voice detector whose file the release does not ship.
		if v, _ := out["audio_chunk_mode"].(string); (v == "" || v == "auto") && m.hasOption("audio_chunk_mode") {
			out["audio_chunk_mode"] = "fixed"
		}
	case "samsone":
		// Its default instruction asks for a description of the audio, not the words.
		if v, _ := out["instruct"].(string); strings.TrimSpace(v) == "" && m.hasOption("instruct") {
			out["instruct"] = "Transcribe the speech."
		}
	}
	return out
}

// languages are the codes the families that want another spelling are given: ISO 639-1 to the
// English name (Qwen3-ASR), ISO 639-3 (OWSM) and the locale Nemotron's prompt list uses.
var languages = map[string]struct{ name, iso3, locale string }{
	"ar": {"Arabic", "ara", "ar-AR"}, "bg": {"Bulgarian", "bul", "bg-BG"}, "cs": {"Czech", "ces", "cs-CZ"},
	"da": {"Danish", "dan", "da-DK"}, "de": {"German", "deu", "de-DE"}, "el": {"Greek", "ell", "el-GR"},
	"en": {"English", "eng", "en-US"}, "es": {"Spanish", "spa", "es-ES"}, "et": {"Estonian", "est", "et-EE"},
	"fa": {"Persian", "fas", "fa-IR"}, "fi": {"Finnish", "fin", "fi-FI"}, "fil": {"Filipino", "fil", "fil-PH"},
	"fr": {"French", "fra", "fr-FR"}, "he": {"Hebrew", "heb", "he-IL"}, "hi": {"Hindi", "hin", "hi-IN"},
	"hr": {"Croatian", "hrv", "hr-HR"}, "hu": {"Hungarian", "hun", "hu-HU"}, "id": {"Indonesian", "ind", "id-ID"},
	"it": {"Italian", "ita", "it-IT"}, "ja": {"Japanese", "jpn", "ja-JP"}, "ko": {"Korean", "kor", "ko-KR"},
	"lt": {"Lithuanian", "lit", "lt-LT"}, "lv": {"Latvian", "lav", "lv-LV"}, "mk": {"Macedonian", "mkd", "mk-MK"},
	"ms": {"Malay", "msa", "ms-MY"}, "nl": {"Dutch", "nld", "nl-NL"}, "no": {"Norwegian", "nor", "nb-NO"},
	"pl": {"Polish", "pol", "pl-PL"}, "pt": {"Portuguese", "por", "pt-BR"}, "ro": {"Romanian", "ron", "ro-RO"},
	"ru": {"Russian", "rus", "ru-RU"}, "sk": {"Slovak", "slk", "sk-SK"}, "sl": {"Slovenian", "slv", "sl-SI"},
	"sv": {"Swedish", "swe", "sv-SE"}, "th": {"Thai", "tha", "th-TH"}, "tr": {"Turkish", "tur", "tr-TR"},
	"uk": {"Ukrainian", "ukr", "uk-UA"}, "vi": {"Vietnamese", "vie", "vi-VN"}, "yue": {"Cantonese", "yue", "yue-CN"},
	"zh": {"Chinese", "zho", "zh-CN"},
}

// moreISO3 are further ISO 639-1 codes OWSM's 151 languages have.
var moreISO3 = map[string]string{
	"af": "afr", "am": "amh", "as": "asm", "az": "aze", "ba": "bak", "be": "bel", "bn": "ben", "bs": "bos", "ca": "cat",
	"cy": "cym", "eu": "eus", "ga": "gle", "gl": "glg", "gu": "guj", "ha": "hau", "hy": "hye", "is": "isl", "jv": "jav",
	"ka": "kat", "kk": "kaz", "km": "khm", "kn": "kan", "lb": "ltz", "lo": "lao", "ml": "mal", "mn": "mon", "mr": "mar",
	"mt": "mlt", "my": "mya", "ne": "nep", "pa": "pan", "ps": "pus", "so": "som", "sq": "sqi", "sr": "srp", "sw": "swa",
	"ta": "tam", "te": "tel", "tg": "tgk", "ur": "urd", "uz": "uzb", "yo": "yor", "zu": "zul",
}

// languageFor writes a language the way a family wants it, "" for none to be sent. A value that
// is not a code this table knows (a name, a locale, a 639-3 code) is passed on as it is.
func languageFor(family, v string) string {
	v = strings.TrimSpace(v)
	if v == "" {
		return ""
	}
	if strings.EqualFold(v, "auto") {
		switch family {
		case "canary_asr", "cohere_asr", "cohere_asr2", "hviske_asr", "granite5asr", "granite_speech5", "whistle_asr", "vibevoice_asr", "vibevoice_asr_streaming":
			return "" // they have no "auto": leaving it out is their own default
		case "qwen3_asr", "confucius4_r2t2":
			return "Auto"
		}
		return "auto"
	}
	l, ok := languages[strings.ToLower(v)]
	if !ok {
		if iso3 := moreISO3[strings.ToLower(v)]; iso3 != "" && (family == "owsm" || family == "owsm_ctc") {
			return iso3
		}
		return v
	}
	switch family {
	case "qwen3_asr":
		return l.name
	case "owsm", "owsm_ctc":
		return l.iso3
	case "nemotron_asr":
		return l.locale
	}
	return strings.ToLower(v)
}

// postTask posts a body to /v1/tasks/run and returns the answer.
func (s *Server) postTask(ctx context.Context, base string, body []byte) ([]byte, error) {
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
	const limit = 64 << 20
	b, err := io.ReadAll(io.LimitReader(resp.Body, limit+1))
	if err != nil {
		return nil, err
	}
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("the audio.cpp server answered HTTP %d: %s", resp.StatusCode, serverMessage(b))
	}
	if len(b) > limit {
		return nil, errors.New("the answer is longer than 64 MB")
	}
	return b, nil
}

type taskSpan struct {
	Start   float64 `json:"start_sample"`
	End     float64 `json:"end_sample"`
	Text    string  `json:"text"`
	Word    string  `json:"word"`
	Speaker any     `json:"speaker_id"`
}

type taskText struct {
	Text     *string    `json:"text"`
	Language string     `json:"language"`
	Segments []taskSpan `json:"segments"`
	Turns    []taskSpan `json:"speaker_turns"`
	Words    []taskSpan `json:"words"`
}

func (p taskSpan) span(text string) Span {
	s := Span{Start: math.Round(p.Start/asrRate*1000) / 1000, End: math.Round(p.End/asrRate*1000) / 1000, Text: strings.TrimSpace(text)}
	if p.Speaker != nil {
		s.Speaker = strings.TrimSpace(fmt.Sprint(p.Speaker))
	}
	return s
}

func spans(in []taskSpan, text func(taskSpan) string) []Span {
	var out []Span
	for _, p := range in {
		if s := p.span(text(p)); s.Text != "" {
			out = append(out, s)
		}
	}
	return out
}

// mossTimes are the marks MOSS-Transcribe-Diarize writes into its text: [0.25] and [S01].
var mossTimes = regexp.MustCompile(`\[(?:\d+(?:\.\d+)?|S\d+)\]`)

// parseTranscript reads a task result (the object itself, or under "result"). Segments are the
// speaker turns when they carry text, else the server's segments, else the words grouped into
// lines.
func (m Model) parseTranscript(b []byte) (Transcript, error) {
	var res struct {
		taskText
		Result *taskText `json:"result"`
		Error  any       `json:"error"`
	}
	if err := json.Unmarshal(b, &res); err != nil {
		return Transcript{}, fmt.Errorf("the audio.cpp server's answer is not JSON: %s", head(b, 200))
	}
	if res.Error != nil {
		return Transcript{}, fmt.Errorf("the audio.cpp server: %s", serverMessage(b))
	}
	r := res.taskText
	if r.Text == nil && res.Result != nil {
		r = *res.Result
	}
	if r.Text == nil {
		return Transcript{}, fmt.Errorf("the audio.cpp server's answer has no text: %s", head(b, 300))
	}
	t := Transcript{Text: strings.TrimSpace(*r.Text), Language: r.Language}
	plain := func(p taskSpan) string { return p.Text }
	t.Words = spans(r.Words, func(p taskSpan) string { return p.Word })
	turns := spans(r.Turns, plain)
	switch {
	case len(turns) > 0:
		t.Segments = turns
	default:
		t.Segments = spans(r.Segments, plain)
		if len(t.Segments) == 0 {
			t.Segments = lines(t.Words)
		}
		for i := range t.Segments {
			t.Segments[i].Speaker = speakerAt(r.Turns, (t.Segments[i].Start+t.Segments[i].End)/2)
		}
	}
	switch m.Family {
	case "moss_transcribe_diarize":
		if len(t.Segments) > 0 {
			var out []string
			for _, s := range t.Segments {
				line := strings.TrimSpace(mossTimes.ReplaceAllString(s.Text, ""))
				if s.Speaker != "" {
					line = s.Speaker + ": " + line
				}
				out = append(out, line)
			}
			t.Text = strings.Join(out, "\n")
		}
	case "ming3_audio":
		// Its text is "<language>\t<transcript>".
		if lang, text, ok := strings.Cut(t.Text, "\t"); ok && len(lang) <= 20 {
			t.Text = strings.TrimSpace(text)
			if t.Language == "" {
				t.Language = strings.Trim(strings.TrimSpace(lang), "<>")
			}
		}
	}
	return t, nil
}

func speakerAt(turns []taskSpan, second float64) string {
	for _, p := range turns {
		if second >= p.Start/asrRate && second <= p.End/asrRate {
			return p.span("").Speaker
		}
	}
	return ""
}

// lines groups timed words into subtitle-sized pieces: a new one after a pause, the end of a
// sentence, 7 seconds or 80 characters.
func lines(words []Span) []Span {
	sort.SliceStable(words, func(i, j int) bool { return words[i].Start < words[j].Start })
	var out []Span
	for _, w := range words {
		n := len(out) - 1
		if n < 0 || w.Start-out[n].End > 0.8 || w.End-out[n].Start > 7 || len([]rune(out[n].Text)) >= 80 || endsSentence(out[n].Text) {
			out = append(out, w)
			continue
		}
		sep := " "
		if first := []rune(w.Text)[0]; unicode.In(first, unicode.Han, unicode.Hiragana, unicode.Katakana) || unicode.IsPunct(first) {
			sep = ""
		}
		out[n].Text += sep + w.Text
		out[n].End = w.End
	}
	return out
}

func endsSentence(s string) bool {
	for _, e := range []string{".", "?", "!", "。", "？", "！"} {
		if strings.HasSuffix(s, e) {
			return true
		}
	}
	return false
}
