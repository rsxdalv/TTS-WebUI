package react_ui_backend

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
)

// maxControlAnswer bounds what a capability call reads back: an inline WAV of up to 20 MiB, as base64.
const maxControlAnswer = 40 << 20

// coreControl is the MCP server's way to the core's control API (mcp.Control): the router's own
// client, which holds the token. A tool never names an address, a path or a token.
type coreControl struct{ core *Core }

func (c coreControl) GetJSON(ctx context.Context, path string, out any) error {
	return c.call(ctx, http.MethodGet, path, nil, out)
}

func (c coreControl) PostJSON(ctx context.Context, path string, body, out any) error {
	payload, err := json.Marshal(body)
	if err != nil {
		return errors.New("could not encode the request")
	}
	return c.call(ctx, http.MethodPost, path, payload, out)
}

func (c coreControl) call(ctx context.Context, method, path string, payload []byte, out any) error {
	var body io.Reader
	ct := ""
	if payload != nil {
		body, ct = bytes.NewReader(payload), "application/json"
	}
	resp, err := c.core.do(ctx, method, path, body, ct)
	if err != nil {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		return errors.New("the core is not reachable")
	}
	defer resp.Body.Close()
	data, err := io.ReadAll(io.LimitReader(resp.Body, maxControlAnswer+1))
	if err != nil {
		return errors.New("reading the core's answer failed")
	}
	if len(data) > maxControlAnswer {
		return errors.New("the core's answer is too large")
	}
	if resp.StatusCode != http.StatusOK {
		// The control API answers {"error": "..."}: pass its own words on (they never carry a key).
		var e struct {
			Error string `json:"error"`
		}
		if json.Unmarshal(data, &e) == nil && strings.TrimSpace(e.Error) != "" {
			return errors.New(strings.Join(strings.Fields(e.Error), " "))
		}
		return errors.New("the core answered " + resp.Status)
	}
	if err := json.Unmarshal(data, out); err != nil {
		return errors.New("the core's answer is not valid JSON")
	}
	return nil
}
