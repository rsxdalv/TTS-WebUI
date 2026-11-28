package assistant

import (
	"encoding/json"
	"errors"
	"fmt"
	"strings"
)

// The browser sends the conversation as it holds it: AI SDK UI messages, whose
// tool calls are parts with an input and an output. The server keeps no state.
const (
	MaxMessages  = 200
	maxTextTotal = 400_000
)

// UIPart is one part of a UI message. Only text and finished tool parts are
// used; anything else (reasoning, files, step markers) is ignored.
type UIPart struct {
	Type       string          `json:"type"`
	Text       string          `json:"text"`
	ToolCallID string          `json:"toolCallId"`
	ToolName   string          `json:"toolName"`
	State      string          `json:"state"`
	Input      json.RawMessage `json:"input"`
	Output     json.RawMessage `json:"output"`
	ErrorText  string          `json:"errorText"`
}

// UIMessage is a message of the browser's conversation.
type UIMessage struct {
	ID    string   `json:"id"`
	Role  string   `json:"role"`
	Parts []UIPart `json:"parts"`
}

func (p UIPart) toolName() string {
	if p.Type == "dynamic-tool" {
		return p.ToolName
	}
	if n, ok := strings.CutPrefix(p.Type, "tool-"); ok {
		return n
	}
	return ""
}

// ToMessages turns the browser's conversation into model messages. Only user
// and assistant messages are accepted (a client must not be able to add a system
// message), and a tool call without a finished result is left out: a history
// with a dangling tool call is refused by the APIs.
func ToMessages(in []UIMessage) ([]Message, error) {
	if len(in) == 0 {
		return nil, errors.New("no messages")
	}
	if len(in) > MaxMessages {
		return nil, fmt.Errorf("a conversation holds at most %d messages", MaxMessages)
	}
	total := 0
	var out []Message
	for _, m := range in {
		switch m.Role {
		case "user":
			var blocks []Block
			for _, p := range m.Parts {
				if p.Type == "text" && strings.TrimSpace(p.Text) != "" {
					total += len(p.Text)
					blocks = append(blocks, Block{Type: "text", Text: p.Text})
				}
			}
			if len(blocks) > 0 {
				out = append(out, Message{Role: "user", Blocks: blocks})
			}
		case "assistant":
			var cur, res []Block
			flush := func() {
				if len(cur) > 0 {
					out = append(out, Message{Role: "assistant", Blocks: cur})
					cur = nil
				}
				if len(res) > 0 {
					out = append(out, Message{Role: "user", Blocks: res})
					res = nil
				}
			}
			for _, p := range m.Parts {
				if p.Type == "text" {
					if strings.TrimSpace(p.Text) == "" {
						continue
					}
					if len(res) > 0 {
						flush()
					}
					total += len(p.Text)
					cur = append(cur, Block{Type: "text", Text: p.Text})
					continue
				}
				name := p.toolName()
				if name == "" || p.ToolCallID == "" {
					continue
				}
				var text string
				isErr := false
				switch p.State {
				case "output-available":
					var o struct {
						Text    string `json:"text"`
						IsError bool   `json:"isError"`
					}
					_ = json.Unmarshal(p.Output, &o)
					text, isErr = o.Text, o.IsError
				case "output-error":
					text, isErr = p.ErrorText, true
				default:
					continue
				}
				total += len(text)
				input := p.Input
				if len(input) == 0 || string(input) == "null" {
					input = json.RawMessage("{}")
				}
				cur = append(cur, Block{Type: "tool_use", ID: p.ToolCallID, Name: name, Input: input})
				res = append(res, Block{Type: "tool_result", ID: p.ToolCallID, Text: text, IsError: isErr})
			}
			flush()
		default:
			return nil, errors.New("messages must be user or assistant messages")
		}
		if total > maxTextTotal {
			return nil, errors.New("the conversation is too long; start a new chat")
		}
	}
	if len(out) == 0 || out[len(out)-1].Role != "user" {
		return nil, errors.New("the last message must be from the user")
	}
	return out, nil
}
