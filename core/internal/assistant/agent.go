package assistant

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"unicode/utf8"
)

// Defaults of the loop, the same rules as the chat route of apps/assistant.
const (
	DefaultMaxSteps     = 8
	MaxStepsLimit       = 20
	DefaultMaxToolChars = 12_000
)

// StepLimitNote is added after the history on the last allowed step, where the
// model may not call tools any more. Without it a long chain of calls ends with
// no answer at all.
const StepLimitNote = "STEP LIMIT REACHED: you cannot call any more tools. Write the final answer now, from the tool results above. Say what you could not check."

const (
	refusalText  = "The model declined to answer this request. Rephrase it and try again."
	maxTokenText = "\n\n(The answer was cut off because the model reached its output limit.)"
)

// Sink receives what happens during a run, in order. The HTTP layer turns it
// into the browser stream.
type Sink interface {
	StepStart()
	Text(delta string)
	ToolCall(id, name string, input json.RawMessage)
	ToolResult(id string, res ToolResult)
	// Title is the name the model gave the chat (see title.go). It is not a tool
	// call the user sees.
	Title(title string)
	StepEnd()
}

// Config is one run.
type Config struct {
	Provider     Provider
	Tools        Toolbox
	System       string
	MaxSteps     int
	MaxToolChars int
	MaxTokens    int
	// NeedTitle offers the model the set_chat_title tool (the first turn of a
	// chat, when the user wants the model to name it). It costs no request: see title.go.
	NeedTitle bool
}

// Run answers the last message of history: the model may call tools, up to
// MaxSteps model calls, and the last of them has no tools. The first error
// (the provider's, or a cancelled context) ends it.
func Run(ctx context.Context, cfg Config, history []Message, sink Sink) error {
	steps := cfg.MaxSteps
	if steps <= 0 {
		steps = DefaultMaxSteps
	}
	steps = min(steps, MaxStepsLimit)
	capChars := cfg.MaxToolChars
	if capChars <= 0 {
		capChars = DefaultMaxToolChars
	}
	var defs []ToolDef
	if cfg.Tools != nil {
		defs = cfg.Tools.Defs()
	}
	if cfg.NeedTitle {
		defs = append(slices.Clone(defs), titleToolDef)
	}
	titled := false

	msgs := slices.Clone(history)
	for step := 0; step < steps; step++ {
		last := step == steps-1
		req := Request{System: cfg.System, Messages: msgs, Tools: defs, NoTools: last, MaxTokens: cfg.MaxTokens}
		if last && steps > 1 {
			req.Messages = append(slices.Clone(msgs), Message{Role: "user", Blocks: []Block{{Type: "text", Text: StepLimitNote}}})
		}
		sink.StepStart()
		turn, err := cfg.Provider.Stream(ctx, req, sink.Text)
		if err != nil {
			return err
		}
		msgs = append(msgs, Message{Role: "assistant", Blocks: turn.Blocks})

		switch turn.StopReason {
		case "refusal":
			sink.Text(refusalText)
		case "max_tokens":
			sink.Text(maxTokenText)
		}
		// The model's tool calls, apart from the title call, which is not one the user sees.
		var uses, titleUses []Block
		hasText := false
		for _, b := range turn.Blocks {
			switch {
			case b.Type == "text" && strings.TrimSpace(b.Text) != "":
				hasText = true
			// A call to the title tool that was not offered (a model can make one up) is
			// a no-op too: an "unknown tool" answer would cost a request.
			case b.Type == "tool_use" && b.Name == TitleToolName:
				titleUses = append(titleUses, b)
			case b.Type == "tool_use":
				uses = append(uses, b)
			}
		}
		for _, u := range titleUses {
			if t := titleOf(u.Input); cfg.NeedTitle && t != "" && !titled {
				titled = true
				sink.Title(t)
			}
		}
		// The run is over when the model asked for nothing more. A response that is
		// the answer plus the title call is over too: the title needs no round of its
		// own. A title call alone, with no answer, does get one.
		runnable := len(uses) > 0 && cfg.Tools != nil
		if last || (!runnable && (len(titleUses) == 0 || hasText)) {
			sink.StepEnd()
			return nil
		}

		for _, u := range uses {
			sink.ToolCall(u.ID, u.Name, u.Input)
		}
		results := make([]Block, 0, len(uses)+len(titleUses))
		for _, b := range turn.Blocks {
			if b.Type != "tool_use" {
				continue
			}
			if b.Name == TitleToolName {
				results = append(results, Block{Type: "tool_result", ID: b.ID, Text: "Title saved."})
				continue
			}
			if err := ctx.Err(); err != nil {
				return err
			}
			res := cfg.Tools.Call(ctx, b.Name, b.Input)
			res.Text = capText(res.Text, capChars)
			sink.ToolResult(b.ID, res)
			results = append(results, Block{Type: "tool_result", ID: b.ID, Text: res.Text, IsError: res.IsError})
		}
		msgs = append(msgs, Message{Role: "user", Blocks: results})
		sink.StepEnd()
	}
	return nil
}

func capText(s string, limit int) string {
	if len(s) <= limit {
		return s
	}
	// Do not cut a multi-byte character in half.
	cut := limit
	for cut > 0 && !utf8.RuneStart(s[cut]) {
		cut--
	}
	return s[:cut] + fmt.Sprintf("\n...[truncated: %d more characters; ask a narrower question]", len(s)-cut)
}
