package mcp

// The Python extensions, as capabilities, from the pages they bring (EXT-PAGES.md): a page.json
// already says what the engine takes (its state is the request body, its bound controls are the
// parameters with their ranges and choices). Nothing here is written per engine: an extension that
// ships a page whose generate call takes a text prompt is a capability.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"math/rand/v2"
	"strings"
)

// Page is an installed extension page, as the host found it.
type Page struct {
	ID   string
	Name string
	// Speech is true for a page the menu files under Text-to-Speech; any other makes "audio"
	// (sound effects or music: the page does not say which).
	Speech bool
	// Ready is true when the extension's environment is installed.
	Ready bool
	// NeedsLoad is true for a page with a load_model call: the engine runs only a loaded model.
	NeedsLoad bool
	// Route is the host's own name for the page's generate call; only the source reads it.
	Route string
	// Omit are the state fields the page leaves out of its request.
	Omit []string
	// JSON is the page.json.
	JSON []byte
}

// PageSource finds the pages and runs their generate call. The host implements it: this package
// does not know engines, routes or files.
type PageSource interface {
	Pages(ctx context.Context) ([]Page, error)
	// Generate sends body as the page would and returns the WAV of the answer.
	Generate(ctx context.Context, p Page, body map[string]any) (wav []byte, err error)
}

// PagesProvider offers the extension pages of src as capabilities, under "ext:<page id>".
func PagesProvider(src PageSource) Provider { return pagesProvider{src} }

type pagesProvider struct{ src PageSource }

func (pagesProvider) Name() string { return "ext" }

// promptFields are the state fields that can be the prompt, best first.
var promptFields = []string{"text", "prompt", "tags"}

// secretFields are never parameters, whatever a page binds: a secret is not a tool argument. What
// else Generate does not take is the record's omit to say.
var secretFields = map[string]bool{"token": true, "hf_token": true, "api_key": true, "password": true, "secret": true}

// pageModel is what the provider reads from one page.json.
type pageModel struct {
	state  map[string]any
	prompt string
	voices []string
	params []Param
	// seedField and randomField are set for a page with a seed control.
	seedField, randomField string
	// files are the bound file inputs: these tools send none.
	files []string
	// loaded are the controls whose choices the page fetches at run time. They stay at their
	// default: a free text there can name a file (a Bark voice), which a tool argument never may.
	loaded []string
	// models are the choices of a model control, so a search finds a model inside an engine.
	models []string
}

type pageNode struct {
	Type     string            `json:"type"`
	Props    map[string]any    `json:"props"`
	Children []json.RawMessage `json:"children"`
}

// walkPage calls fn for every element, in page order. Text children are skipped.
func walkPage(raw json.RawMessage, depth int, fn func(pageNode)) {
	var n pageNode
	if depth > 40 || json.Unmarshal(raw, &n) != nil {
		return
	}
	fn(n)
	for _, c := range n.Children {
		walkPage(c, depth+1, fn)
	}
}

// parsePage reads what a page takes. ok is false for a page with no text prompt (a converter that
// takes audio): these tools cannot run it.
func parsePage(p Page) (pageModel, bool) {
	var doc struct {
		State map[string]any  `json:"state"`
		Root  json.RawMessage `json:"root"`
	}
	if json.Unmarshal(p.JSON, &doc) != nil || doc.State == nil {
		return pageModel{}, false
	}
	m := pageModel{state: doc.State}
	omit := map[string]bool{}
	for _, k := range p.Omit {
		omit[k] = true
	}
	type control struct {
		node pageNode
		bind string
	}
	var controls []control
	seen := map[string]bool{}
	walkPage(doc.Root, 0, func(n pageNode) {
		bind, _ := n.Props["bind"].(string)
		if _, inState := doc.State[bind]; bind == "" || !inState || omit[bind] || secretFields[bind] || seen[bind] || n.Type == "Tabs" {
			return
		}
		seen[bind] = true
		controls = append(controls, control{n, bind})
	})
	for _, want := range promptFields {
		for _, c := range controls {
			if c.bind == want && (c.node.Type == "TextArea" || c.node.Type == "TextInput") {
				m.prompt = want
			}
		}
		if m.prompt != "" {
			break
		}
	}
	if m.prompt == "" {
		return pageModel{}, false
	}
	for _, c := range controls {
		if c.bind == m.prompt {
			continue
		}
		props := c.node.Props
		label, _ := props["label"].(string)
		param := Param{Name: c.bind, Description: clip(oneLine(label), 60), Default: doc.State[c.bind]}
		switch c.node.Type {
		case "Slider":
			param.Min, param.Max = number(props["min"]), number(props["max"])
			param.Type = "float"
			if whole(props["step"]) && whole(props["min"]) && whole(props["max"]) && whole(doc.State[c.bind]) {
				param.Type = "int"
			}
		case "Toggle":
			param.Type = "bool"
		case "TextArea", "TextInput":
			param.Type = "string"
		case "Radio", "Select":
			values, fixed, ok := choices(props["options"])
			switch {
			case !fixed: // filled in by the page at run time: see pageModel.loaded
				m.loaded = append(m.loaded, c.bind)
				continue
			case !ok: // not text values: leave the page's default
				continue
			default:
				param.Type, param.Values = "enum", values
			}
			if c.bind == "model_name" || c.bind == "model" || c.bind == "variant" {
				m.models = append(m.models, values...)
			}
			if c.bind == "voice" && len(values) > 0 {
				m.voices = values
				continue
			}
		case "SeedInput":
			m.seedField = c.bind
			m.randomField = "use_random_seed"
			if r, ok := props["randomBind"].(string); ok && r != "" {
				m.randomField = r
			}
			param = Param{Name: c.bind, Type: "int", Description: "random when left out"}
		case "FileInput":
			m.files = append(m.files, c.bind)
			continue
		default:
			continue
		}
		m.params = append(m.params, param)
	}
	// A page may keep a seed and "random seed" in its state with no control for them: honour it, or
	// every run would repeat the same seed.
	_, hasSeed := doc.State["seed"].(float64)
	_, hasRandom := doc.State["use_random_seed"].(bool)
	if m.seedField == "" && hasSeed && hasRandom && !omit["seed"] && !seen["seed"] {
		m.seedField, m.randomField = "seed", "use_random_seed"
		m.params = append(m.params, Param{Name: "seed", Type: "int", Description: "random when left out"})
	}
	return m, true
}

func number(v any) *float64 {
	if f, ok := v.(float64); ok {
		return &f
	}
	return nil
}

func whole(v any) bool {
	f, ok := v.(float64)
	return ok && f == math.Trunc(f)
}

// choices reads a control's options. fixed is false when the page computes them; ok is false when
// a value is not text.
func choices(v any) (values []string, fixed, ok bool) {
	list, isList := v.([]any)
	if !isList {
		return nil, false, true
	}
	for _, o := range list {
		if m, isMap := o.(map[string]any); isMap {
			o = m["value"]
		}
		s, isText := o.(string)
		if !isText {
			return nil, true, false
		}
		values = append(values, s)
	}
	return values, true, true
}

func (p Page) capability(m pageModel) Capability {
	kind, what := "audio", "sound effects or music"
	if p.Speech {
		kind, what = "tts", "speech"
	}
	sum := p.Name + ": " + what + " (Python extension)"
	if len(m.models) > 1 {
		sum += ", models: " + strings.Join(m.models, ", ")
	}
	return Capability{ID: p.ID, Kind: kind, Engine: "Python", Name: p.Name, Summary: sum, Ready: p.Ready,
		Family: strings.Join(m.models, " ")}
}

func (pp pagesProvider) List(ctx context.Context) ([]Capability, error) {
	pages, err := pp.src.Pages(ctx)
	if err != nil {
		return nil, err
	}
	var out []Capability
	for _, p := range pages {
		if m, ok := parsePage(p); ok {
			out = append(out, p.capability(m))
		}
	}
	return out, nil
}

func (pp pagesProvider) find(ctx context.Context, id string) (Page, pageModel, error) {
	pages, err := pp.src.Pages(ctx)
	if err != nil {
		return Page{}, pageModel{}, err
	}
	for _, p := range pages {
		if p.ID != id {
			continue
		}
		m, ok := parsePage(p)
		if !ok {
			return Page{}, pageModel{}, fmt.Errorf("%q takes no text prompt, so these tools cannot run it", clip(id, 60))
		}
		return p, m, nil
	}
	return Page{}, pageModel{}, fmt.Errorf("there is no extension page %q", clip(id, 60))
}

func (pp pagesProvider) Describe(ctx context.Context, id string) (Detail, error) {
	p, m, err := pp.find(ctx, id)
	if err != nil {
		return Detail{}, err
	}
	c := p.capability(m)
	c.Summary = ""
	d := Detail{Capability: c, Voices: m.voices, Params: m.params, PromptLabel: "the description of the sound or music"}
	if p.Speech {
		d.PromptLabel = "the text to speak"
	}
	if len(m.files) > 0 {
		d.Notes = append(d.Notes, "Audio inputs ("+strings.Join(m.files, ", ")+") cannot be sent through these tools.")
	}
	if len(m.loaded) > 0 {
		d.Notes = append(d.Notes, "Choices the app's page loads at run time ("+strings.Join(m.loaded, ", ")+") cannot be set here: the page's default is used.")
	}
	if p.NeedsLoad {
		d.Notes = append(d.Notes, "This engine runs only a loaded model, and these tools cannot load one: the user loads it on the engine's page in the app first.")
	}
	d.Notes = append(d.Notes,
		"The first run of a model may download its weights (several GB) and starting the engine can take minutes: say so to the user first if the model may be new.",
		"Licence: see the model's About page in the app; several of these weights are non-commercial.")
	return d, nil
}

func (pp pagesProvider) Run(ctx context.Context, id string, r RunRequest) (RunResult, error) {
	p, m, err := pp.find(ctx, id)
	if err != nil {
		return RunResult{}, err
	}
	// The page's request: its whole state with the user's values, without the omitted fields.
	body := map[string]any{}
	for k, v := range m.state {
		body[k] = v
	}
	for _, k := range m.files {
		if _, ref := body[k].(map[string]any); ref {
			body[k] = nil // a page's sample file is not something to send from here
		}
	}
	body[m.prompt] = r.Prompt
	if r.Voice != "" {
		body["voice"] = r.Voice
	}
	for k, v := range r.Params {
		body[k] = v
	}
	note := ""
	if m.seedField != "" {
		if _, given := r.Params[m.seedField]; !given {
			if random, _ := m.state[m.randomField].(bool); random {
				body[m.seedField] = float64(rand.Int32())
			}
		}
		if _, has := m.state[m.randomField]; has {
			body[m.randomField] = false
		}
		note = fmt.Sprintf(" Seed %.0f.", asNumber(body[m.seedField]))
	}
	for _, k := range p.Omit {
		delete(body, k)
	}
	wav, err := pp.src.Generate(ctx, p, body)
	if err != nil {
		if p.NeedsLoad {
			err = fmt.Errorf("%w (is a model loaded? The user loads one on this engine's page in the app)", err)
		}
		return RunResult{}, err
	}
	if len(wav) == 0 {
		return RunResult{}, errors.New("the engine answered without audio")
	}
	return RunResult{WAV: wav, Note: fmt.Sprintf("WAV audio, %d bytes, from %s.%s", len(wav), p.Name, note)}, nil
}

func asNumber(v any) float64 {
	f, _ := v.(float64)
	return f
}
