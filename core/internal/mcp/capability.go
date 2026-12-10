package mcp

// Capabilities: the app's audio models behind THREE fixed tools.
//
// One tool per model would put hundreds of schemas in the model's context and change with every
// install. Instead the tool list never grows; what the app can do is a catalog the model reads in
// steps, each step small and capped:
//
//	list_capabilities   one line per capability (id, kind, engine, ready, summary); filters and
//	                    paging; installed ones only unless asked
//	describe_capability the parameters, limits and licence of ONE capability
//	run_capability      run it: a prompt (or, for speech to text, a clip) plus parameters
//	                    checked against what describe showed
//
// A Provider is one source of capabilities (the speech API, audio.cpp, later Python extensions
// and ONNX). Providers know their engine; this file knows nothing about any of them.
// See documentation/core-rewrite/MCP.md, "Capabilities".

import (
	"context"
	"errors"
	"fmt"
	"math"
	"sort"
	"strings"
	"unicode/utf8"

	sdk "github.com/modelcontextprotocol/go-sdk/mcp"
)

// Limits that keep every answer small, however large the catalog grows.
const (
	listDefault    = 20
	listMax        = 50
	maxListChars   = 4000
	maxDetailChars = 3500
	maxSummary     = 90
	maxParamDesc   = 160
	maxIDLen       = 120
	maxChoiceChars = 900
)

// Capability is one line of the catalog.
type Capability struct {
	// ID is local to its provider; the tools show and take "<provider>:<id>".
	ID string
	// Kind is what it makes from a prompt: "tts", "sfx" or "music". "asr" (speech to text) is the
	// other way round: it takes a clip and gives text.
	Kind string
	// Engine is a short name for where it runs ("audio.cpp", "speech API").
	Engine string
	Name   string
	// Summary is one line; longer text belongs in Detail.Notes.
	Summary string
	// Ready is true when it can run now (installed). The tools never install anything.
	Ready bool
	// Family groups the sizes and builds of one model, so a search for it finds them all.
	Family string
}

// Param is one parameter of a capability. Type is "int", "float", "bool", "string" or "enum"
// (the vocabulary of the audio.cpp model specs).
type Param struct {
	Name        string
	Type        string
	Description string
	Required    bool
	Default     any
	Min, Max    *float64
	Values      []string
}

// Detail is everything run_capability needs to know, shown by describe_capability.
type Detail struct {
	Capability
	// PromptLabel says what the prompt is ("text to speak", "description of the sound").
	PromptLabel string
	// PromptMax is the longest prompt in characters (0 means MaxTextChars).
	PromptMax int
	// Voices are the voice names a speech capability has; empty means it takes no voice.
	Voices []string
	// Params are the options beyond the prompt and the voice.
	Params []Param
	// Notes are short facts: licence and commercial use, size, hardware, limits.
	Notes []string
}

// RunRequest is a checked request.
type RunRequest struct {
	Prompt string
	Voice  string
	Params map[string]any
	// Audio is the WAV of the clip a speech-to-text run was asked for; it has no Prompt.
	Audio []byte
}

// RunResult is a finished run: audio, or for speech to text the Text that was heard.
type RunResult struct {
	WAV  []byte
	Text string
	Note string
}

// Provider is one source of capabilities.
type Provider interface {
	// Name is the id prefix: lower-case letters, digits and "-".
	Name() string
	List(ctx context.Context) ([]Capability, error)
	Describe(ctx context.Context, id string) (Detail, error)
	Run(ctx context.Context, id string, r RunRequest) (RunResult, error)
}

// Options configure NewWith.
type Options struct {
	// Providers add the three capability tools. With none the server has only the speech tools.
	Providers []Provider
	// Clips is the audio speech-to-text capabilities can be given. Nil: they cannot run.
	Clips Clips
	// Redact is for a caller that is not this app's own page (another program over HTTP): error
	// texts of the engines and the control API lose anything that looks like a file path or an
	// address, so a failure does not tell that caller where the app keeps its files.
	Redact bool
}

type registry struct {
	providers []Provider
	clips     Clips
	redact    bool
}

// fail is failure, with the redaction of Options.Redact.
func (r *registry) fail(err error) *sdk.CallToolResult {
	if r.redact {
		return failure(errors.New(redactText(err.Error())))
	}
	return failure(err)
}

func (r *registry) provider(name string) Provider {
	for _, p := range r.providers {
		if p.Name() == name {
			return p
		}
	}
	return nil
}

// split turns "audiocpp:moss" into its provider and local id.
func (r *registry) split(full string) (Provider, string, error) {
	name, id, ok := strings.Cut(strings.TrimSpace(full), ":")
	if !ok || id == "" || len(full) > maxIDLen {
		return nil, "", fmt.Errorf("%q is not a capability id; take one from list_capabilities", clip(full, 60))
	}
	p := r.provider(name)
	if p == nil {
		return nil, "", fmt.Errorf("no capability %q; take an id from list_capabilities", clip(full, 60))
	}
	return p, id, nil
}

type listArgs struct {
	Kind            string `json:"kind,omitempty" jsonschema:"only this kind: tts, sfx (sound effects), music or asr (speech to text); Python engines that make either of the last two show as audio"`
	Query           string `json:"query,omitempty" jsonschema:"words to find in the id, name, family or summary"`
	IncludeNotReady bool   `json:"include_not_installed,omitempty" jsonschema:"also list models that are not installed (they cannot run until the user installs them in the app)"`
	Limit           int    `json:"limit,omitempty" jsonschema:"how many lines, default 20, at most 50"`
	Offset          int    `json:"offset,omitempty" jsonschema:"skip this many lines, to read the next page"`
}

type describeArgs struct {
	ID string `json:"id" jsonschema:"a capability id from list_capabilities, such as audiocpp:stable_audio_3_small_sfx_q8_0"`
}

type runArgs struct {
	ID     string         `json:"id" jsonschema:"a capability id from list_capabilities"`
	Prompt string         `json:"prompt,omitempty" jsonschema:"the text to speak, or the description of the sound or music; leave it out for speech to text"`
	Audio  string         `json:"audio,omitempty" jsonschema:"speech to text only: the name of the clip to transcribe, as listed by describe_capability or in an earlier clip note"`
	Voice  string         `json:"voice,omitempty" jsonschema:"a voice name, only if describe_capability lists voices"`
	Params map[string]any `json:"params,omitempty" jsonschema:"parameters named by describe_capability, for example {\"duration_sec\": 4}"`
}

func addCapabilityTools(s *sdk.Server, reg *registry) {
	sdk.AddTool(s, &sdk.Tool{
		Name: "list_capabilities",
		Description: "Find what the app can do with audio: text to speech (tts), sound effects (sfx), music and speech to text (asr). " +
			"Returns one short line per model. Then call describe_capability for the one you want, then run_capability.",
		Annotations: readOnlyHints(),
	}, func(ctx context.Context, _ *sdk.CallToolRequest, a listArgs) (*sdk.CallToolResult, any, error) {
		return text(reg.list(ctx, a)), nil, nil
	})

	sdk.AddTool(s, &sdk.Tool{
		Name:        "describe_capability",
		Description: "The parameters, limits and licence of one capability from list_capabilities. Call it before run_capability.",
		Annotations: readOnlyHints(),
	}, func(ctx context.Context, _ *sdk.CallToolRequest, a describeArgs) (*sdk.CallToolResult, any, error) {
		p, id, err := reg.split(a.ID)
		if err != nil {
			return reg.fail(err), nil, nil
		}
		d, err := p.Describe(ctx, id)
		if err != nil {
			return reg.fail(err), nil, nil
		}
		out := formatDetail(p.Name(), d)
		if d.Kind == "asr" {
			out += "\n" + reg.clipLine(ctx)
		}
		return text(out), nil, nil
	})

	sdk.AddTool(s, &sdk.Tool{
		Name:        "run_capability",
		Description: "Run one capability: generate audio (returns a WAV clip the user hears, and a one-line note) or, for speech to text, transcribe a clip (returns the text). Parameters are checked against describe_capability.",
		Annotations: generateHints(),
	}, func(ctx context.Context, call *sdk.CallToolRequest, a runArgs) (*sdk.CallToolResult, any, error) {
		p, id, err := reg.split(a.ID)
		if err != nil {
			return reg.fail(err), nil, nil
		}
		d, err := p.Describe(ctx, id)
		if err != nil {
			return reg.fail(err), nil, nil
		}
		req, err := checkRun(d, a)
		if err != nil {
			return reg.fail(err), nil, nil
		}
		if d.Kind == "asr" {
			if reg.clips == nil {
				return reg.fail(fmt.Errorf("this server has no clips to transcribe")), nil, nil
			}
			if req.Audio, err = reg.clips.Open(ctx, strings.TrimSpace(a.Audio)); err != nil {
				return reg.fail(err), nil, nil
			}
		}
		stop := heartbeat(ctx, call, "run_capability")
		res, err := p.Run(ctx, id, req)
		stop()
		if err != nil {
			return reg.fail(err), nil, nil
		}
		if d.Kind == "asr" {
			heard := strings.TrimSpace(res.Text)
			if heard == "" {
				heard = "(no words were heard)"
			}
			out := "Transcript:\n" + clip(heard, maxTranscriptChars)
			if note := strings.TrimSpace(res.Note); note != "" {
				out = note + "\n" + out
			}
			return text(out), nil, nil
		}
		if len(res.WAV) < 12 || string(res.WAV[:4]) != "RIFF" || string(res.WAV[8:12]) != "WAVE" {
			return reg.fail(fmt.Errorf("the engine answered but not with a WAV file")), nil, nil
		}
		if len(res.WAV) > MaxAudioBytes {
			return reg.fail(fmt.Errorf("the clip is larger than the %d byte limit", MaxAudioBytes)), nil, nil
		}
		note := strings.TrimSpace(res.Note)
		if note == "" {
			note = fmt.Sprintf("WAV audio, %d bytes.", len(res.WAV))
		}
		return &sdk.CallToolResult{Content: []sdk.Content{
			&sdk.AudioContent{Data: res.WAV, MIMEType: "audio/wav"},
			&sdk.TextContent{Text: note},
		}}, nil, nil
	})
}

// clipLine tells the model what it may name as the audio of a speech-to-text run.
func (r *registry) clipLine(ctx context.Context) string {
	var names []string
	if r.clips != nil {
		names = r.clips.Recent(ctx)
	}
	if len(names) == 0 {
		return "audio (required): the name of a clip. There is none yet: generate one, or the user makes one in the app."
	}
	if len(names) > maxClipsShown {
		names = names[:maxClipsShown]
	}
	return "audio (required): the name of a clip. Newest first: " + strings.Join(names, ", ")
}

// list answers list_capabilities. A provider that fails is named in the answer and does not hide
// the others.
func (r *registry) list(ctx context.Context, a listArgs) string {
	type row struct {
		full string
		c    Capability
	}
	var rows []row
	var problems []string
	for _, p := range r.providers {
		caps, err := p.List(ctx)
		if err != nil {
			msg := err.Error()
			if r.redact {
				msg = redactText(msg)
			}
			problems = append(problems, fmt.Sprintf("%s is unavailable: %s", p.Name(), clip(msg, 120)))
			continue
		}
		for _, c := range caps {
			rows = append(rows, row{p.Name() + ":" + c.ID, c})
		}
	}
	kind := strings.ToLower(strings.TrimSpace(a.Kind))
	words := strings.Fields(strings.ToLower(a.Query))
	counts := map[string]int{}
	notReady := 0
	var shown []row
	for _, x := range rows {
		// With no clips to give it, speech to text could never run: do not offer it.
		if x.c.Kind == "asr" && r.clips == nil {
			continue
		}
		if kind != "" && x.c.Kind != kind && !(x.c.Kind == "audio" && (kind == "sfx" || kind == "music")) {
			continue
		}
		hay := strings.ToLower(x.full + " " + x.c.Name + " " + x.c.Family + " " + x.c.Summary + " " + x.c.Kind)
		match := true
		for _, w := range words {
			if !strings.Contains(hay, w) {
				match = false
				break
			}
		}
		if !match {
			continue
		}
		if !x.c.Ready && !a.IncludeNotReady {
			notReady++
			continue
		}
		counts[x.c.Kind]++
		shown = append(shown, x)
	}
	sort.SliceStable(shown, func(i, j int) bool {
		a, b := shown[i], shown[j]
		if a.c.Ready != b.c.Ready {
			return a.c.Ready
		}
		if a.c.Kind != b.c.Kind {
			return a.c.Kind < b.c.Kind
		}
		return a.full < b.full
	})

	limit := a.Limit
	if limit <= 0 {
		limit = listDefault
	}
	if limit > listMax {
		limit = listMax
	}
	offset := max(a.Offset, 0)
	end := min(offset+limit, len(shown))
	var b strings.Builder
	switch {
	case len(shown) == 0:
		b.WriteString("No capability matches.")
	case offset >= len(shown):
		fmt.Fprintf(&b, "Nothing at offset %d: there are %d matches.", offset, len(shown))
	default:
		fmt.Fprintf(&b, "%d-%d of %d", offset+1, end, len(shown))
		if kind == "" {
			b.WriteString(" (" + countsLine(counts) + ")")
		}
		b.WriteString(". Columns: id | kind | engine | state | summary\n")
		for _, x := range shown[offset:end] {
			state := "ready"
			if !x.c.Ready {
				state = "not installed"
			}
			line := fmt.Sprintf("%s | %s | %s | %s | %s\n", x.full, x.c.Kind, x.c.Engine, state, clip(oneLine(x.c.Summary), maxSummary))
			if b.Len()+len(line) > maxListChars {
				fmt.Fprintf(&b, "(cut at %d characters; ask for a smaller limit or a narrower query)\n", maxListChars)
				end = -1
				break
			}
			b.WriteString(line)
		}
		if end >= 0 && end < len(shown) {
			fmt.Fprintf(&b, "More: repeat with offset %d.\n", end)
		}
	}
	if notReady > 0 {
		fmt.Fprintf(&b, "\n%d matching models are not installed and are left out; the user installs models in the app. Set include_not_installed to list them.", notReady)
	}
	for _, p := range problems {
		b.WriteString("\nNote: " + p + ".")
	}
	return strings.TrimRight(b.String(), "\n")
}

func countsLine(c map[string]int) string {
	kinds := make([]string, 0, len(c))
	for k := range c {
		kinds = append(kinds, k)
	}
	sort.Strings(kinds)
	parts := make([]string, 0, len(kinds))
	for _, k := range kinds {
		parts = append(parts, fmt.Sprintf("%s %d", k, c[k]))
	}
	return strings.Join(parts, ", ")
}

func formatDetail(provider string, d Detail) string {
	var b strings.Builder
	fmt.Fprintf(&b, "%s:%s | %s | %s | %s\n", provider, d.ID, d.Kind, d.Engine, ternary(d.Ready, "ready", "NOT INSTALLED: it cannot run until the user installs it in the app"))
	if d.Name != "" {
		b.WriteString(oneLine(d.Name) + "\n")
	}
	if d.Summary != "" {
		b.WriteString(clip(oneLine(d.Summary), 300) + "\n")
	}
	promptMax := d.PromptMax
	if promptMax <= 0 {
		promptMax = MaxTextChars
	}
	label := d.PromptLabel
	if label == "" {
		label = "the text or description"
	}
	if d.Kind == "asr" {
		b.WriteString("prompt: none; leave it out\n")
	} else {
		fmt.Fprintf(&b, "prompt (required, at most %d characters): %s\n", promptMax, oneLine(label))
	}
	if len(d.Voices) > 0 {
		fmt.Fprintf(&b, "voice (optional): one of %s\n", clip(strings.Join(d.Voices, ", "), 400))
	} else {
		b.WriteString("voice: none; leave it out\n")
	}
	if len(d.Params) == 0 {
		b.WriteString("params: none\n")
	} else {
		b.WriteString("params (all optional unless marked):\n")
		for _, p := range d.Params {
			b.WriteString("- " + formatParam(p) + "\n")
		}
	}
	for _, n := range d.Notes {
		b.WriteString("note: " + clip(oneLine(n), 200) + "\n")
	}
	out := strings.TrimRight(b.String(), "\n")
	if len(out) > maxDetailChars {
		out = out[:maxDetailChars] + "..."
	}
	return out
}

func formatParam(p Param) string {
	var b strings.Builder
	b.WriteString(p.Name + " (" + p.Type)
	if p.Min != nil || p.Max != nil {
		lo, hi := "", ""
		if p.Min != nil {
			lo = fmt.Sprint(*p.Min)
		}
		if p.Max != nil {
			hi = fmt.Sprint(*p.Max)
		}
		b.WriteString(", " + lo + ".." + hi)
	}
	if len(p.Values) > 0 {
		b.WriteString(", one of " + choiceList(p.Values, "|"))
	}
	if p.Default != nil {
		b.WriteString(fmt.Sprintf(", default %v", p.Default))
	}
	if p.Required {
		b.WriteString(", REQUIRED")
	}
	b.WriteString(")")
	if p.Description != "" {
		b.WriteString(": " + clip(oneLine(p.Description), maxParamDesc))
	}
	return b.String()
}

// checkRun checks a run_capability call against the capability's description: the prompt, the
// voice and every parameter, each refused with a message that names it and what is allowed. The
// engine checks again; this is what makes the first error a useful one.
func checkRun(d Detail, a runArgs) (RunRequest, error) {
	if !d.Ready {
		return RunRequest{}, fmt.Errorf("%q is not installed. This tool cannot install it; the user can install it in the app", a.ID)
	}
	switch {
	case d.Kind == "asr":
		if strings.TrimSpace(a.Audio) == "" {
			return RunRequest{}, fmt.Errorf("audio is required: the name of the clip to transcribe (describe_capability lists them)")
		}
		if len(a.Audio) > maxNameLen {
			return RunRequest{}, fmt.Errorf("clip names are limited to %d bytes", maxNameLen)
		}
		if strings.TrimSpace(a.Prompt) != "" {
			return RunRequest{}, fmt.Errorf("speech to text takes no prompt; leave it out")
		}
	case a.Audio != "":
		return RunRequest{}, fmt.Errorf("this capability takes no audio; leave it out")
	case strings.TrimSpace(a.Prompt) == "":
		return RunRequest{}, fmt.Errorf("prompt is required")
	}
	limit := d.PromptMax
	if limit <= 0 {
		limit = MaxTextChars
	}
	if n := utf8.RuneCountInString(a.Prompt); n > limit {
		return RunRequest{}, fmt.Errorf("the prompt is %d characters; this capability takes at most %d", n, limit)
	}
	if len(a.Voice) > maxNameLen {
		return RunRequest{}, fmt.Errorf("voice names are limited to %d bytes", maxNameLen)
	}
	if a.Voice != "" {
		if len(d.Voices) == 0 {
			return RunRequest{}, fmt.Errorf("this capability has no voices; leave voice out")
		}
		found := false
		for _, v := range d.Voices {
			found = found || v == a.Voice
		}
		if !found {
			return RunRequest{}, fmt.Errorf("no voice %q; it has %s", clip(a.Voice, 40), clip(strings.Join(d.Voices, ", "), 300))
		}
	}
	spec := map[string]Param{}
	names := make([]string, 0, len(d.Params))
	for _, p := range d.Params {
		spec[p.Name] = p
		names = append(names, p.Name)
	}
	sort.Strings(names)
	for k, v := range a.Params {
		p, ok := spec[k]
		if !ok {
			if len(names) == 0 {
				return RunRequest{}, fmt.Errorf("this capability takes no params, not %q", clip(k, 40))
			}
			return RunRequest{}, fmt.Errorf("no param %q; it has %s", clip(k, 40), strings.Join(names, ", "))
		}
		if err := checkValue(p, v); err != nil {
			return RunRequest{}, err
		}
	}
	for _, p := range d.Params {
		if !p.Required || p.Default != nil {
			continue
		}
		if v, ok := a.Params[p.Name]; !ok || v == nil {
			return RunRequest{}, fmt.Errorf("param %q is required: %s", p.Name, clip(oneLine(p.Description), maxParamDesc))
		}
	}
	return RunRequest{Prompt: a.Prompt, Voice: a.Voice, Params: a.Params}, nil
}

func checkValue(p Param, v any) error {
	switch p.Type {
	case "int", "float":
		f, ok := v.(float64)
		if !ok || math.IsNaN(f) || math.IsInf(f, 0) {
			return fmt.Errorf("param %q is a number", p.Name)
		}
		if p.Type == "int" && f != math.Trunc(f) {
			return fmt.Errorf("param %q is a whole number", p.Name)
		}
		if p.Min != nil && f < *p.Min {
			return fmt.Errorf("param %q is at least %v", p.Name, *p.Min)
		}
		if p.Max != nil && f > *p.Max {
			return fmt.Errorf("param %q is at most %v", p.Name, *p.Max)
		}
	case "bool":
		if _, ok := v.(bool); !ok {
			return fmt.Errorf("param %q is true or false", p.Name)
		}
	default: // string, enum
		s, ok := v.(string)
		if !ok {
			return fmt.Errorf("param %q is text", p.Name)
		}
		if len(s) > 2000 {
			return fmt.Errorf("param %q is longer than 2000 bytes", p.Name)
		}
		if len(p.Values) == 0 && looksLikeLocation(s) {
			return fmt.Errorf("param %q is text, not a file path or an address", p.Name)
		}
		if len(p.Values) > 0 {
			for _, x := range p.Values {
				if x == s {
					return nil
				}
			}
			return fmt.Errorf("param %q is one of %s", p.Name, choiceList(p.Values, ", "))
		}
	}
	return nil
}

// choiceList joins the choices of a parameter, cut for the long ones (a language list can have a
// thousand entries) with the number there are.
func choiceList(values []string, sep string) string {
	joined := strings.Join(values, sep)
	if utf8.RuneCountInString(joined) <= maxChoiceChars {
		return joined
	}
	return fmt.Sprintf("%s (%d choices in all)", clip(joined, maxChoiceChars), len(values))
}

// oneLine makes text a single printable line.
func oneLine(s string) string {
	return strings.Join(strings.Fields(strings.Map(func(r rune) rune {
		if r < 0x20 || r == 0x7f {
			return ' '
		}
		return r
	}, s)), " ")
}

// clip shortens s to at most n characters, with "..." when it cut.
func clip(s string, n int) string {
	if utf8.RuneCountInString(s) <= n {
		return s
	}
	r := []rune(s)
	return string(r[:n]) + "..."
}

func ternary[T any](c bool, a, b T) T {
	if c {
		return a
	}
	return b
}

// looksLikeLocation is true for text that names a file or a network address: an absolute or home
// path, a Windows drive, a UNC path, a ".." step, or a URL. A free-text parameter is words; an
// engine that reads a file from one would let a caller choose which file.
func looksLikeLocation(s string) bool {
	t := strings.TrimSpace(s)
	if t == "" {
		return false
	}
	switch t[0] {
	case '/', '\\', '~':
		return true
	}
	if len(t) >= 3 && t[1] == ':' && (t[2] == '\\' || t[2] == '/') && (t[0]|0x20 >= 'a' && t[0]|0x20 <= 'z') {
		return true
	}
	if strings.Contains(t, "://") || strings.Contains(t, "../") || strings.Contains(t, "..\\") {
		return true
	}
	return false
}

// redactText replaces what looks like a path or a network address in an error text.
func redactText(s string) string {
	words := strings.Fields(s)
	for i, w := range words {
		core := strings.Trim(w, "\"'`()[]{}<>,;:.")
		switch {
		case strings.ContainsAny(core, "/\\") && len(core) > 1:
			words[i] = "<path>"
		case len(core) >= 3 && core[1] == ':' && core[0]|0x20 >= 'a' && core[0]|0x20 <= 'z':
			words[i] = "<path>"
		case isAddress(core):
			words[i] = "<address>"
		}
	}
	return strings.Join(words, " ")
}

// isAddress is true for a dotted IPv4 address with or without a port, or localhost:port.
func isAddress(w string) bool {
	host, port, hasPort := strings.Cut(w, ":")
	if hasPort && (port == "" || strings.Trim(port, "0123456789") != "") {
		return false
	}
	if host == "localhost" {
		return hasPort
	}
	parts := strings.Split(host, ".")
	if len(parts) != 4 {
		return false
	}
	for _, p := range parts {
		if p == "" || len(p) > 3 || strings.Trim(p, "0123456789") != "" {
			return false
		}
	}
	return true
}
