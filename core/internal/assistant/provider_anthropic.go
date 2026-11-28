package assistant

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"sort"
	"strings"
	"time"
)

// AnthropicBase is the API address; a test points BaseURL elsewhere.
const AnthropicBase = "https://api.anthropic.com"

const anthropicVersion = "2023-06-01"

// Anthropic is the Messages API with streaming. No thinking, no provider
// features beyond tool use: it is the plain loop. BaseURL is the address without
// the /v1 (https://api.anthropic.com); other servers that speak this API, such as
// a gateway, take their own.
type Anthropic struct {
	BaseURL string
	APIKey  string
	Model   string
	// KeyOptional lets a request go without a key (a local gateway). The real
	// Anthropic API always needs one.
	KeyOptional bool
	Client      *http.Client
}

// IsAnthropicHost says whether base is the real Anthropic API.
func IsAnthropicHost(base string) bool {
	u, err := url.Parse(strings.TrimSpace(base))
	return err == nil && strings.EqualFold(u.Hostname(), "api.anthropic.com")
}

func (a *Anthropic) client() *http.Client {
	if a.Client != nil {
		return a.Client
	}
	return &http.Client{Timeout: 10 * time.Minute}
}

func (a *Anthropic) base() string {
	if a.BaseURL != "" {
		// "…/v1" is a common way to write the address; the paths below add it.
		return strings.TrimSuffix(strings.TrimRight(a.BaseURL, "/"), "/v1")
	}
	return AnthropicBase
}

func (a *Anthropic) newRequest(ctx context.Context, method, path string, body []byte) (*http.Request, error) {
	if a.APIKey == "" && !a.KeyOptional {
		return nil, errEmptyKey
	}
	var rd *bytes.Reader
	if body != nil {
		rd = bytes.NewReader(body)
	}
	var req *http.Request
	var err error
	if rd != nil {
		req, err = http.NewRequestWithContext(ctx, method, a.base()+path, rd)
	} else {
		req, err = http.NewRequestWithContext(ctx, method, a.base()+path, nil)
	}
	if err != nil {
		return nil, errors.New("could not build the request")
	}
	if a.APIKey != "" {
		req.Header.Set("x-api-key", a.APIKey)
	}
	req.Header.Set("anthropic-version", anthropicVersion)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	return req, nil
}

func (a *Anthropic) Models(ctx context.Context) ([]string, error) {
	req, err := a.newRequest(ctx, http.MethodGet, "/v1/models?limit=100", nil)
	if err != nil {
		return nil, err
	}
	resp, err := a.client().Do(req)
	if err != nil {
		return nil, errors.New("Anthropic is not reachable")
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, httpError("Anthropic", resp)
	}
	return modelIDs(resp.Body)
}

func anthropicBody(model string, req Request) ([]byte, error) {
	type obj = map[string]any
	msgs := make([]obj, 0, len(req.Messages))
	for _, m := range req.Messages {
		var content []obj
		for _, b := range m.Blocks {
			switch b.Type {
			case "text":
				if strings.TrimSpace(b.Text) != "" {
					content = append(content, obj{"type": "text", "text": b.Text})
				}
			case "tool_use":
				input := b.Input
				if len(input) == 0 {
					input = json.RawMessage("{}")
				}
				content = append(content, obj{"type": "tool_use", "id": b.ID, "name": b.Name, "input": input})
			case "tool_result":
				r := obj{"type": "tool_result", "tool_use_id": b.ID, "content": b.Text}
				if b.IsError {
					r["is_error"] = true
				}
				content = append(content, r)
			}
		}
		if len(content) > 0 {
			msgs = append(msgs, obj{"role": m.Role, "content": content})
		}
	}
	max := req.MaxTokens
	if max <= 0 {
		max = 4096
	}
	body := obj{"model": model, "max_tokens": max, "messages": msgs, "stream": true}
	if req.System != "" {
		body["system"] = req.System
	}
	if len(req.Tools) > 0 {
		tools := make([]obj, 0, len(req.Tools))
		for _, t := range req.Tools {
			schema := t.Schema
			if len(schema) == 0 {
				schema = json.RawMessage(`{"type":"object"}`)
			}
			tools = append(tools, obj{"name": t.Name, "description": t.Description, "input_schema": schema})
		}
		body["tools"] = tools
		if req.NoTools {
			body["tool_choice"] = obj{"type": "none"}
		}
	}
	return json.Marshal(body)
}

func (a *Anthropic) Stream(ctx context.Context, req Request, onText func(string)) (Turn, error) {
	payload, err := anthropicBody(a.Model, req)
	if err != nil {
		return Turn{}, err
	}
	hr, err := a.newRequest(ctx, http.MethodPost, "/v1/messages", payload)
	if err != nil {
		return Turn{}, err
	}
	resp, err := a.client().Do(hr)
	if err != nil {
		if ctx.Err() != nil {
			return Turn{}, ctx.Err()
		}
		return Turn{}, errors.New("Anthropic is not reachable")
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return Turn{}, httpError("Anthropic", resp)
	}

	blocks := map[int]*Block{}
	inputs := map[int]*strings.Builder{}
	stop := ""
	err = readSSE(resp.Body, func(_, data string) error {
		var ev struct {
			Type         string `json:"type"`
			Index        int    `json:"index"`
			ContentBlock struct {
				Type string `json:"type"`
				ID   string `json:"id"`
				Name string `json:"name"`
			} `json:"content_block"`
			Delta struct {
				Type        string `json:"type"`
				Text        string `json:"text"`
				PartialJSON string `json:"partial_json"`
				StopReason  string `json:"stop_reason"`
			} `json:"delta"`
			Error struct {
				Message string `json:"message"`
			} `json:"error"`
		}
		if err := json.Unmarshal([]byte(data), &ev); err != nil {
			return nil // not an event we know
		}
		switch ev.Type {
		case "content_block_start":
			switch ev.ContentBlock.Type {
			case "text":
				blocks[ev.Index] = &Block{Type: "text"}
			case "tool_use":
				blocks[ev.Index] = &Block{Type: "tool_use", ID: ev.ContentBlock.ID, Name: ev.ContentBlock.Name}
				inputs[ev.Index] = &strings.Builder{}
			}
		case "content_block_delta":
			b := blocks[ev.Index]
			if b == nil {
				return nil
			}
			switch ev.Delta.Type {
			case "text_delta":
				b.Text += ev.Delta.Text
				if onText != nil && ev.Delta.Text != "" {
					onText(ev.Delta.Text)
				}
			case "input_json_delta":
				if in := inputs[ev.Index]; in != nil {
					in.WriteString(ev.Delta.PartialJSON)
				}
			}
		case "content_block_stop":
			if b, in := blocks[ev.Index], inputs[ev.Index]; b != nil && in != nil {
				s := strings.TrimSpace(in.String())
				if s == "" {
					s = "{}"
				}
				b.Input = json.RawMessage(s)
			}
		case "message_delta":
			if ev.Delta.StopReason != "" {
				stop = ev.Delta.StopReason
			}
		case "error":
			return fmt.Errorf("Anthropic: %s", clean(ev.Error.Message))
		}
		return nil
	})
	if err != nil {
		if ctx.Err() != nil {
			return Turn{}, ctx.Err()
		}
		return Turn{}, err
	}
	idx := make([]int, 0, len(blocks))
	for i := range blocks {
		idx = append(idx, i)
	}
	sort.Ints(idx)
	turn := Turn{StopReason: map[string]string{
		"end_turn": "end", "stop_sequence": "end", "tool_use": "tool_use",
		"max_tokens": "max_tokens", "refusal": "refusal",
	}[stop]}
	for _, i := range idx {
		turn.Blocks = append(turn.Blocks, *blocks[i])
	}
	if turn.StopReason == "" {
		turn.StopReason = "end"
	}
	return turn, nil
}

// modelIDs reads {"data":[{"id":..}]}.
func modelIDs(r io.Reader) ([]string, error) {
	var out struct {
		Data []struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	if err := json.NewDecoder(io.LimitReader(r, 4<<20)).Decode(&out); err != nil {
		return nil, errors.New("the model list is not valid JSON")
	}
	ids := make([]string, 0, len(out.Data))
	for _, m := range out.Data {
		if m.ID != "" {
			ids = append(ids, m.ID)
		}
	}
	return ids, nil
}
