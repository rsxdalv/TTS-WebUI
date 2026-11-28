// Package assistant is the chat assistant of the Assistant tab: an LLM (Anthropic
// or any OpenAI-compatible endpoint) that works with this app's own MCP server
// (core/internal/mcp) in a bounded tool loop, and streams the result to the
// browser in the AI SDK "UI message stream" format. See
// documentation/core-rewrite/ASSISTANT.md.
//
// It is the Go counterpart of the chat route of apps/assistant in
// food.iecava.net (Vercel AI SDK, Next.js): same loop rules (a step cap, a last
// step without tools, capped tool output, a tool allowlist), no accounts, no
// privacy layer, no database.
package assistant

import (
	"context"
	"encoding/json"
)

// Block is one piece of a message. Type is "text", "tool_use" or "tool_result".
type Block struct {
	Type string
	Text string // text, or the model-visible result of a tool
	// ID is the tool call id: of a tool_use, and of the tool_result that answers it.
	ID      string
	Name    string          // tool_use
	Input   json.RawMessage // tool_use: a JSON object
	IsError bool            // tool_result
}

// Message is one turn. Role is "user" or "assistant"; the results of tool calls
// are the blocks of a user message (the Anthropic shape; the OpenAI provider
// turns them into "tool" messages).
type Message struct {
	Role   string
	Blocks []Block
}

// ToolDef is a tool the model may call.
type ToolDef struct {
	Name        string
	Description string
	Schema      json.RawMessage // JSON Schema of the arguments
}

// Request is one model call.
type Request struct {
	System   string
	Messages []Message
	Tools    []ToolDef
	// NoTools forbids calling a tool in this call. The tools stay in the request:
	// the history has tool calls in it and the APIs refuse that without them.
	NoTools   bool
	MaxTokens int
}

// Turn is what the model answered.
type Turn struct {
	Blocks []Block
	// StopReason is "end", "tool_use", "max_tokens" or "refusal".
	StopReason string
}

// Provider is one LLM API. Stream calls onText for every piece of answer text
// as it arrives and returns the whole turn.
type Provider interface {
	Stream(ctx context.Context, req Request, onText func(string)) (Turn, error)
	// Models lists the model ids the endpoint offers (also a key check).
	Models(ctx context.Context) ([]string, error)
}

// AudioRef is a clip a tool produced, for the browser. The model never sees the
// bytes, only a note with the id.
type AudioRef struct {
	ID      string  `json:"id"`
	URL     string  `json:"url"`
	MIME    string  `json:"mime"`
	Seconds float64 `json:"seconds"`
	Bytes   int     `json:"bytes"`
	// History is the Outputs history folder the clip was saved to, when it was.
	History string `json:"history,omitempty"`
}

// ToolResult is the outcome of a tool call. Text is what the model reads.
type ToolResult struct {
	Text    string     `json:"text"`
	IsError bool       `json:"isError,omitempty"`
	Audio   []AudioRef `json:"audio,omitempty"`
}

// Toolbox is the set of tools the model can use.
type Toolbox interface {
	Defs() []ToolDef
	Call(ctx context.Context, name string, input json.RawMessage) ToolResult
}
