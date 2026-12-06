package mcp

import (
	"context"
	"fmt"
)

// SpeechAPIProvider offers the models of the OpenAI-compatible speech API (the Backend) as
// "tts" capabilities. Ids are the API's model ids.
func SpeechAPIProvider(b *Backend) Provider { return speechProvider{b} }

type speechProvider struct{ b *Backend }

func (speechProvider) Name() string { return "speech-api" }

func (p speechProvider) List(ctx context.Context) ([]Capability, error) {
	ids, err := p.b.Models(ctx)
	if err != nil {
		return nil, err
	}
	out := make([]Capability, 0, len(ids))
	for _, id := range ids {
		out = append(out, Capability{ID: id, Kind: "tts", Engine: "speech API", Name: id, Ready: true,
			Summary: "Text to speech through the app's OpenAI-compatible API", Family: id})
	}
	return out, nil
}

func (p speechProvider) Describe(ctx context.Context, id string) (Detail, error) {
	caps, err := p.List(ctx)
	if err != nil {
		return Detail{}, err
	}
	for _, c := range caps {
		if c.ID == id {
			lo, hi := minSpeed, maxSpeed
			return Detail{
				Capability:  c,
				PromptLabel: "the text to speak",
				PromptMax:   MaxTextChars,
				Params: []Param{{Name: "speed", Type: "float", Description: "speaking speed, 1 is normal",
					Default: 1.0, Min: &lo, Max: &hi}},
				Notes: []string{"The voice is a name the API knows; leave it out for its default."},
			}, nil
		}
	}
	return Detail{}, fmt.Errorf("the speech API has no model %q", clip(id, 60))
}

func (p speechProvider) Run(ctx context.Context, id string, r RunRequest) (RunResult, error) {
	speed, _ := r.Params["speed"].(float64)
	wav, err := p.b.Speak(ctx, SpeechRequest{Text: r.Prompt, Model: id, Voice: r.Voice, Speed: speed})
	if err != nil {
		return RunResult{}, err
	}
	return RunResult{WAV: wav}, nil
}
