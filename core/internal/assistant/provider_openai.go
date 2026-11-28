package assistant

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"sort"
	"strings"
	"time"
)

// OpenAI is any server that speaks the Chat Completions API with streaming:
// OpenAI, OpenRouter, LM Studio, Ollama, llama.cpp, vLLM. APIKey may be empty
// (local servers).
type OpenAI struct {
	BaseURL string // for example https://api.openai.com/v1
	APIKey  string
	Model   string
	Client  *http.Client
}

// ValidateBaseURL checks a user-given endpoint: http or https, a host, no
// credentials in it.
func ValidateBaseURL(s string) (string, error) {
	s = strings.TrimSpace(s)
	u, err := url.Parse(s)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		return "", fmt.Errorf("%q must be an http or https URL", s)
	}
	if u.User != nil {
		return "", errors.New("the URL must not contain credentials; use the API key field")
	}
	return strings.TrimRight(s, "/"), nil
}

func (o *OpenAI) client() *http.Client {
	if o.Client != nil {
		return o.Client
	}
	return &http.Client{Timeout: 10 * time.Minute}
}

func (o *OpenAI) newRequest(ctx context.Context, method, path string, body []byte) (*http.Request, error) {
	base, err := ValidateBaseURL(o.BaseURL)
	if err != nil {
		return nil, err
	}
	var req *http.Request
	if body != nil {
		req, err = http.NewRequestWithContext(ctx, method, base+path, bytes.NewReader(body))
	} else {
		req, err = http.NewRequestWithContext(ctx, method, base+path, nil)
	}
	if err != nil {
		return nil, errors.New("could not build the request")
	}
	if o.APIKey != "" {
		req.Header.Set("Authorization", "Bearer "+o.APIKey)
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	return req, nil
}

func (o *OpenAI) Models(ctx context.Context) ([]string, error) {
	req, err := o.newRequest(ctx, http.MethodGet, "/models", nil)
	if err != nil {
		return nil, err
	}
	resp, err := o.client().Do(req)
	if err != nil {
		return nil, errors.New("the endpoint is not reachable")
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, httpError("the endpoint", resp)
	}
	return modelIDs(resp.Body)
}

func openAIBody(model string, req Request) ([]byte, error) {
	type obj = map[string]any
	var msgs []obj
	if req.System != "" {
		msgs = append(msgs, obj{"role": "system", "content": req.System})
	}
	for _, m := range req.Messages {
		switch m.Role {
		case "assistant":
			var text strings.Builder
			var calls []obj
			for _, b := range m.Blocks {
				switch b.Type {
				case "text":
					text.WriteString(b.Text)
				case "tool_use":
					args := string(b.Input)
					if strings.TrimSpace(args) == "" {
						args = "{}"
					}
					calls = append(calls, obj{"id": b.ID, "type": "function", "function": obj{"name": b.Name, "arguments": args}})
				}
			}
			msg := obj{"role": "assistant"}
			if text.Len() > 0 {
				msg["content"] = text.String()
			} else if len(calls) == 0 {
				continue
			} else {
				msg["content"] = nil
			}
			if len(calls) > 0 {
				msg["tool_calls"] = calls
			}
			msgs = append(msgs, msg)
		default:
			var text []string
			for _, b := range m.Blocks {
				switch b.Type {
				case "tool_result":
					msgs = append(msgs, obj{"role": "tool", "tool_call_id": b.ID, "content": b.Text})
				case "text":
					if strings.TrimSpace(b.Text) != "" {
						text = append(text, b.Text)
					}
				}
			}
			if len(text) > 0 {
				msgs = append(msgs, obj{"role": "user", "content": strings.Join(text, "\n\n")})
			}
		}
	}
	body := obj{"model": model, "messages": msgs, "stream": true}
	if len(req.Tools) > 0 {
		tools := make([]obj, 0, len(req.Tools))
		for _, t := range req.Tools {
			schema := t.Schema
			if len(schema) == 0 {
				schema = json.RawMessage(`{"type":"object"}`)
			}
			tools = append(tools, obj{"type": "function", "function": obj{"name": t.Name, "description": t.Description, "parameters": schema}})
		}
		body["tools"] = tools
		if req.NoTools {
			body["tool_choice"] = "none"
		}
	}
	return json.Marshal(body)
}

func (o *OpenAI) Stream(ctx context.Context, req Request, onText func(string)) (Turn, error) {
	if strings.TrimSpace(o.Model) == "" {
		return Turn{}, errors.New("no model is set for the OpenAI-compatible endpoint")
	}
	payload, err := openAIBody(o.Model, req)
	if err != nil {
		return Turn{}, err
	}
	hr, err := o.newRequest(ctx, http.MethodPost, "/chat/completions", payload)
	if err != nil {
		return Turn{}, err
	}
	resp, err := o.client().Do(hr)
	if err != nil {
		if ctx.Err() != nil {
			return Turn{}, ctx.Err()
		}
		return Turn{}, errors.New("the endpoint is not reachable")
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return Turn{}, httpError("the endpoint", resp)
	}

	var text strings.Builder
	calls := map[int]*Block{}
	args := map[int]*strings.Builder{}
	finish := ""
	err = readSSE(resp.Body, func(_, data string) error {
		if strings.TrimSpace(data) == "[DONE]" {
			return nil
		}
		var ch struct {
			Choices []struct {
				Delta struct {
					Content   string `json:"content"`
					ToolCalls []struct {
						Index    int    `json:"index"`
						ID       string `json:"id"`
						Function struct {
							Name      string `json:"name"`
							Arguments string `json:"arguments"`
						} `json:"function"`
					} `json:"tool_calls"`
				} `json:"delta"`
				FinishReason string `json:"finish_reason"`
			} `json:"choices"`
			Error json.RawMessage `json:"error"`
		}
		if err := json.Unmarshal([]byte(data), &ch); err != nil {
			return nil
		}
		if len(ch.Error) > 0 && string(ch.Error) != "null" {
			return fmt.Errorf("the endpoint reported an error: %s", apiMessage([]byte(`{"error":`+string(ch.Error)+`}`)))
		}
		for _, c := range ch.Choices {
			if c.Delta.Content != "" {
				text.WriteString(c.Delta.Content)
				if onText != nil {
					onText(c.Delta.Content)
				}
			}
			for _, tc := range c.Delta.ToolCalls {
				b := calls[tc.Index]
				if b == nil {
					b = &Block{Type: "tool_use"}
					calls[tc.Index] = b
					args[tc.Index] = &strings.Builder{}
				}
				if tc.ID != "" {
					b.ID = tc.ID
				}
				if tc.Function.Name != "" {
					b.Name = tc.Function.Name
				}
				args[tc.Index].WriteString(tc.Function.Arguments)
			}
			if c.FinishReason != "" {
				finish = c.FinishReason
			}
		}
		return nil
	})
	if err != nil {
		if ctx.Err() != nil {
			return Turn{}, ctx.Err()
		}
		return Turn{}, err
	}

	var turn Turn
	if text.Len() > 0 {
		turn.Blocks = append(turn.Blocks, Block{Type: "text", Text: text.String()})
	}
	idx := make([]int, 0, len(calls))
	for i := range calls {
		idx = append(idx, i)
	}
	sort.Ints(idx)
	for _, i := range idx {
		b := calls[i]
		s := strings.TrimSpace(args[i].String())
		if s == "" {
			s = "{}"
		}
		b.Input = json.RawMessage(s)
		if b.ID == "" {
			b.ID = fmt.Sprintf("call_%d", i)
		}
		turn.Blocks = append(turn.Blocks, *b)
	}
	switch {
	case len(calls) > 0:
		turn.StopReason = "tool_use" // some servers finish a tool call with "stop"
	case finish == "length":
		turn.StopReason = "max_tokens"
	case finish == "content_filter":
		turn.StopReason = "refusal"
	default:
		turn.StopReason = "end"
	}
	return turn, nil
}
