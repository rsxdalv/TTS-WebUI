package mcp

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"strings"
)

// Control is how a provider reaches the app's control API (the host sends the token; a tool
// argument never names an address or a path). Both methods answer the JSON body of a 200
// and an error that carries the API's own message otherwise.
type Control interface {
	GetJSON(ctx context.Context, path string, out any) error
	PostJSON(ctx context.Context, path string, body, out any) error
}

// AudioCPPProvider offers the audio.cpp models as capabilities, from GET /api/audiocpp/status:
// the ones that take a prompt (tts, sfx, music), run with POST /api/audiocpp/speech asking for
// the audio inline (no file saved, no History entry: that is the host's choice), and speech to
// text (asr), run with POST /api/audiocpp/transcribe on a clip of the host. A speech model that
// also transcribes is two capabilities: its id, and its id with "-asr". Voice conversion and
// separation are left out until the tools can carry their results.
func AudioCPPProvider(c Control) Provider { return audiocppProvider{c} }

type audiocppProvider struct{ c Control }

// The parts of the status answer the provider reads (internal/platform/audiocpp.StatusAnswer).
type acStatus struct {
	Ready  bool      `json:"ready"`
	Detail string    `json:"detail"`
	Models []acModel `json:"models"`
}

type acModel struct {
	ID           string     `json:"id"`
	Name         string     `json:"name"`
	Installed    bool       `json:"installed"`
	Voices       []string   `json:"voices"`
	DefaultVoice string     `json:"default_voice"`
	SizeMB       int        `json:"size_mb"`
	License      string     `json:"license"`
	Commercial   string     `json:"commercial_use"`
	Family       string     `json:"family"`
	Task         string     `json:"task"`
	Options      []acOption `json:"options"`
	Clone        bool       `json:"clone"`
	Languages    []string   `json:"languages"`
	Transcribes  bool       `json:"transcribes"`
	MaxSeconds   int        `json:"max_seconds"`
}

type acOption struct {
	Name        string   `json:"name"`
	Type        string   `json:"type"`
	Description string   `json:"description"`
	Required    bool     `json:"required"`
	Default     any      `json:"default"`
	Min         *float64 `json:"min"`
	Max         *float64 `json:"max"`
	Values      []string `json:"values"`
}

func (m acModel) taskKind() string {
	if m.Task == "" {
		return "tts"
	}
	return m.Task
}

// offered is true for the tasks the tools can run.
func (m acModel) offered() bool {
	switch m.taskKind() {
	case "tts", "sfx", "music", "asr":
		return true
	}
	return false
}

// transcriber is the speech-to-text face of a speech model whose family does both.
func (m acModel) transcriber() acModel {
	m.ID += "-asr"
	m.Task, m.Voices, m.Clone = "asr", nil, false
	m.Name += " (speech to text)"
	return m
}

// both lists a status model as the capabilities it is.
func (m acModel) both() []acModel {
	if m.Transcribes && m.taskKind() != "asr" {
		return []acModel{m, m.transcriber()}
	}
	return []acModel{m}
}

func (p audiocppProvider) Name() string { return "audiocpp" }

func (p audiocppProvider) status(ctx context.Context) (acStatus, error) {
	var st acStatus
	if err := p.c.GetJSON(ctx, "/api/audiocpp/status", &st); err != nil {
		return st, err
	}
	return st, nil
}

func (m acModel) capability() Capability {
	sum := m.Name
	var facts []string
	if m.SizeMB > 0 {
		facts = append(facts, fmt.Sprintf("%.1f GB", float64(m.SizeMB)/1024))
	}
	if m.License != "" {
		facts = append(facts, m.License)
	}
	if m.Commercial != "" {
		facts = append(facts, "commercial: "+m.Commercial)
	}
	if len(facts) > 0 {
		sum += " (" + strings.Join(facts, ", ") + ")"
	}
	return Capability{ID: m.ID, Kind: m.taskKind(), Engine: "audio.cpp", Name: m.Name, Summary: sum,
		Ready: m.Installed, Family: m.Family}
}

func (p audiocppProvider) List(ctx context.Context) ([]Capability, error) {
	st, err := p.status(ctx)
	if err != nil {
		return nil, err
	}
	out := make([]Capability, 0, len(st.Models))
	for _, s := range st.Models {
		for _, m := range s.both() {
			if m.offered() {
				out = append(out, m.capability())
			}
		}
	}
	return out, nil
}

func (p audiocppProvider) Describe(ctx context.Context, id string) (Detail, error) {
	st, err := p.status(ctx)
	if err != nil {
		return Detail{}, err
	}
	var models []acModel
	for _, m := range st.Models {
		models = append(models, m.both()...)
	}
	for _, m := range models {
		if m.ID != id {
			continue
		}
		if !m.offered() {
			return Detail{}, fmt.Errorf("%q is a %s model: it takes audio, which these tools cannot send yet", m.ID, m.taskKind())
		}
		d := Detail{Capability: m.capability(), Voices: m.Voices}
		switch m.taskKind() {
		case "sfx":
			d.PromptLabel = "description of the sound effect, in plain words"
		case "music":
			d.PromptLabel = "description of the music"
		case "asr":
			if m.Family == "samsone" {
				d.Notes = append(d.Notes, "It describes the audio rather than writing out the words: use another model for a transcript.")
			}
			if m.MaxSeconds > 0 {
				d.Notes = append(d.Notes, fmt.Sprintf("Hears at most %d seconds of audio.", m.MaxSeconds))
			}
		default:
			d.PromptLabel = "the text to speak"
		}
		for _, o := range m.Options {
			d.Params = append(d.Params, Param{Name: o.Name, Type: o.Type, Description: o.Description,
				Required: o.Required, Default: o.Default, Min: o.Min, Max: o.Max, Values: o.Values})
		}
		if m.Clone {
			d.Notes = append(d.Notes, "Voice cloning from a reference clip is not available through these tools.")
		}
		if m.Commercial != "" {
			d.Notes = append(d.Notes, "Commercial use: "+m.Commercial+" (licence: "+m.License+").")
		}
		if len(m.Languages) > 0 {
			d.Notes = append(d.Notes, "Languages: "+strings.Join(m.Languages, ", ")+".")
		}
		d.Notes = append(d.Notes, "One generation runs at a time; a second call while one runs fails with a busy message.")
		return d, nil
	}
	return Detail{}, fmt.Errorf("audio.cpp has no model %q", clip(id, 60))
}

type acSpeech struct {
	Model   string         `json:"model"`
	Input   string         `json:"input"`
	Voice   string         `json:"voice,omitempty"`
	Options map[string]any `json:"options,omitempty"`
	Inline  bool           `json:"inline"`
}

type acSpeechResult struct {
	Audio   string  `json:"audio"`
	Seconds float64 `json:"seconds"`
	Model   string  `json:"model"`
	Voice   string  `json:"voice"`
}

type acTranscribe struct {
	Model   string         `json:"model"`
	Audio   string         `json:"audio"`
	Options map[string]any `json:"options,omitempty"`
}

type acTranscript struct {
	Text     string  `json:"text"`
	Language string  `json:"language"`
	Seconds  float64 `json:"seconds"`
	Segments []struct {
		Start   float64 `json:"start"`
		End     float64 `json:"end"`
		Text    string  `json:"text"`
		Speaker string  `json:"speaker"`
	} `json:"segments"`
}

// transcribe runs a speech-to-text model. A transcript with speakers is given turn by turn.
func (p audiocppProvider) transcribe(ctx context.Context, id string, r RunRequest) (RunResult, error) {
	var out acTranscript
	if err := p.c.PostJSON(ctx, "/api/audiocpp/transcribe",
		acTranscribe{Model: id, Audio: base64.StdEncoding.EncodeToString(r.Audio), Options: r.Params}, &out); err != nil {
		return RunResult{}, err
	}
	text := out.Text
	var turns strings.Builder
	speakers := false
	for _, s := range out.Segments {
		speakers = speakers || s.Speaker != ""
		fmt.Fprintf(&turns, "[%.1f-%.1f] %s: %s\n", s.Start, s.End, s.Speaker, s.Text)
	}
	if speakers {
		text = turns.String()
	}
	note := fmt.Sprintf("%.1f s of audio, heard by %s.", out.Seconds, id)
	return RunResult{Text: text, Note: note}, nil
}

func (p audiocppProvider) Run(ctx context.Context, id string, r RunRequest) (RunResult, error) {
	if r.Audio != nil {
		return p.transcribe(ctx, id, r)
	}
	var out acSpeechResult
	err := p.c.PostJSON(ctx, "/api/audiocpp/speech",
		acSpeech{Model: id, Input: r.Prompt, Voice: r.Voice, Options: r.Params, Inline: true}, &out)
	if err != nil {
		return RunResult{}, err
	}
	wav, err := base64.StdEncoding.DecodeString(out.Audio)
	if err != nil {
		return RunResult{}, errors.New("audio.cpp answered with audio that is not base64")
	}
	return RunResult{WAV: wav, Note: fmt.Sprintf("WAV audio, %.1f s, %d bytes, from %s.", out.Seconds, len(wav), id)}, nil
}
