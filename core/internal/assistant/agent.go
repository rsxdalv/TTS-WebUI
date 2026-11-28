package assistant

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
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
		var uses []Block
		for _, b := range turn.Blocks {
			if b.Type == "tool_use" {
				uses = append(uses, b)
			}
		}
		if len(uses) == 0 || last || cfg.Tools == nil {
			sink.StepEnd()
			return nil
		}

		for _, u := range uses {
			sink.ToolCall(u.ID, u.Name, u.Input)
		}
		results := make([]Block, 0, len(uses))
		for _, u := range uses {
			if err := ctx.Err(); err != nil {
				return err
			}
			res := cfg.Tools.Call(ctx, u.Name, u.Input)
			res.Text = capText(res.Text, capChars)
			sink.ToolResult(u.ID, res)
			results = append(results, Block{Type: "tool_result", ID: u.ID, Text: res.Text, IsError: res.IsError})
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
