package mcp

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"strings"
)

// ONNXProvider offers the ONNX (sherpa-onnx) speech models as capabilities, from
// GET /api/onnx/engines, run with POST /api/onnx/speech asking for the audio inline
// (no file saved, no History entry: that is the host's choice). The list is the
// pinned and installed models. Left out: models that speak in the voice of a
// reference clip, which the tools cannot send, and every other shape (they take
// audio or only punctuate).
func ONNXProvider(c Control) Provider { return onnxProvider{c} }

type onnxProvider struct{ c Control }

// onnxPromptMax is internal/platform/onnx.MaxText: the text goes on the program's
// command line.
const onnxPromptMax = 4000

// onnxPrefix starts the package id of a model installed from the catalog; the
// capability id drops it, as the provider's name already says it.
const onnxPrefix = "onnx:"

// The parts of the engines answer the provider reads (internal/platform/onnx.Engine).
type onnxEngine struct {
	Package   string   `json:"package"`
	Name      string   `json:"name"`
	Installed bool     `json:"installed"`
	Voices    int      `json:"voices"`
	Language  string   `json:"language"`
	License   string   `json:"license"`
	Detail    string   `json:"detail"`
	Family    string   `json:"family"`
	Shape     string   `json:"shape"`
	Reference bool     `json:"reference"`
	Languages []string `json:"languages"`
	Options   []string `json:"options"`
}

func (e onnxEngine) id() string    { return strings.TrimPrefix(e.Package, onnxPrefix) }
func (e onnxEngine) offered() bool { return e.Shape == "speech" && !e.Reference }

func (e onnxEngine) capability() Capability {
	sum := e.Name
	var facts []string
	if e.Language != "" {
		facts = append(facts, e.Language)
	}
	if e.License != "" {
		facts = append(facts, e.License)
	}
	if len(facts) > 0 {
		sum += " (" + strings.Join(facts, ", ") + ")"
	}
	return Capability{ID: e.id(), Kind: "tts", Engine: "ONNX", Name: e.Name, Summary: sum,
		Ready: e.Installed, Family: e.Family}
}

func (p onnxProvider) Name() string { return "onnx" }

func (p onnxProvider) engines(ctx context.Context) ([]onnxEngine, error) {
	var out []onnxEngine
	err := p.c.GetJSON(ctx, "/api/onnx/engines", &out)
	return out, err
}

func (p onnxProvider) find(ctx context.Context, id string) (onnxEngine, error) {
	all, err := p.engines(ctx)
	if err != nil {
		return onnxEngine{}, err
	}
	for _, e := range all {
		if e.id() != id {
			continue
		}
		switch {
		case e.Shape != "speech":
			return e, fmt.Errorf("%q is not a speech model: these tools cannot run it", clip(id, 80))
		case e.Reference:
			return e, fmt.Errorf("%q speaks in the voice of a reference clip, which these tools cannot send", clip(id, 80))
		}
		return e, nil
	}
	return onnxEngine{}, fmt.Errorf("ONNX has no model %q", clip(id, 80))
}

func (p onnxProvider) List(ctx context.Context) ([]Capability, error) {
	all, err := p.engines(ctx)
	if err != nil {
		return nil, err
	}
	var out []Capability
	for _, e := range all {
		if e.offered() {
			out = append(out, e.capability())
		}
	}
	return out, nil
}

func (p onnxProvider) Describe(ctx context.Context, id string) (Detail, error) {
	e, err := p.find(ctx, id)
	if err != nil {
		return Detail{}, err
	}
	d := Detail{Capability: e.capability(), PromptLabel: "the text to speak", PromptMax: onnxPromptMax}
	// A model has numbered speakers, not named voices. Voices 0 = the count is not known.
	if e.Voices != 1 {
		zero := 0.0
		s := Param{Name: "speaker", Type: "int", Min: &zero, Default: 0, Description: "speaker number"}
		if e.Voices > 1 {
			last := float64(e.Voices - 1)
			s.Max = &last
		} else {
			s.Description = "speaker number; how many this model has is not known, so use 0 unless the user names one"
		}
		d.Params = append(d.Params, s)
	}
	slow, fast := 0.25, 4.0
	d.Params = append(d.Params, Param{Name: "speed", Type: "float", Min: &slow, Max: &fast, Default: 1, Description: "1 is normal"})
	if len(e.Languages) > 0 {
		d.Params = append(d.Params, Param{Name: "language", Type: "enum", Values: e.Languages, Description: "the language of the text"})
	}
	for _, name := range e.Options {
		d.Params = append(d.Params, Param{Name: name, Type: "string"})
	}
	if !e.Installed && e.Detail != "" {
		d.Notes = append(d.Notes, e.Detail)
	}
	d.Notes = append(d.Notes, "The text may not start with a dash. Runs on the CPU.")
	return d, nil
}

type onnxSpeech struct {
	Package  string            `json:"package"`
	Input    string            `json:"input"`
	Voice    int               `json:"voice"`
	Speed    float64           `json:"speed"`
	Language string            `json:"language,omitempty"`
	Options  map[string]string `json:"options,omitempty"`
	Inline   bool              `json:"inline"`
}

func (p onnxProvider) Run(ctx context.Context, id string, r RunRequest) (RunResult, error) {
	e, err := p.find(ctx, id)
	if err != nil {
		return RunResult{}, err
	}
	in := onnxSpeech{Package: e.Package, Input: r.Prompt, Inline: true}
	for name, v := range r.Params {
		switch x := v.(type) {
		case float64:
			switch name {
			case "speaker":
				in.Voice = int(x)
			case "speed":
				in.Speed = x
			}
		case string:
			if name == "language" {
				in.Language = x
				continue
			}
			if in.Options == nil {
				in.Options = map[string]string{}
			}
			in.Options[name] = x
		}
	}
	var out struct {
		Audio   string  `json:"audio"`
		Seconds float64 `json:"seconds"`
	}
	if err := p.c.PostJSON(ctx, "/api/onnx/speech", in, &out); err != nil {
		return RunResult{}, err
	}
	wav, err := base64.StdEncoding.DecodeString(out.Audio)
	if err != nil {
		return RunResult{}, errors.New("ONNX answered with audio that is not base64")
	}
	return RunResult{WAV: wav, Note: fmt.Sprintf("WAV audio, %.1f s, %d bytes, from %s.", out.Seconds, len(wav), id)}, nil
}
