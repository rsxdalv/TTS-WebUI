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

// AudioCPPProvider offers the audio.cpp models that take a prompt (tts, sfx, music) as
// capabilities, from GET /api/audiocpp/status, and runs them with POST /api/audiocpp/speech
// asking for the audio inline (no file saved, no History entry: that is the host's choice).
// Models that take audio (voice conversion, separation) are left out until the tools can carry a
// clip.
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

// offered is true for the tasks that take a prompt.
func (m acModel) offered() bool {
	switch m.taskKind() {
	case "tts", "sfx", "music":
		return true
	}
	return false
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
	for _, m := range st.Models {
		if m.offered() {
			out = append(out, m.capability())
		}
	}
	return out, nil
}

func (p audiocppProvider) Describe(ctx context.Context, id string) (Detail, error) {
	st, err := p.status(ctx)
	if err != nil {
		return Detail{}, err
	}
	for _, m := range st.Models {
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

func (p audiocppProvider) Run(ctx context.Context, id string, r RunRequest) (RunResult, error) {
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
