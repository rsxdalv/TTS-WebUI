package gradio

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"path/filepath"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/mcp"
)

// Engines calls the engines' api names in process (the MCP server does).
type Engines struct {
	Root, Auth string
	Core       Launcher
}

// Owner returns the engine package that answers an api name, and whether there is one.
func Owner(name string) (string, bool) {
	pkg, owned := engineOwners[name]
	return pkg, owned && gradioEndpoints[name] != nil
}

// Audio makes the call of an api name and reads the audio file of the answer, as a page's Generate
// button does, starting the engine if it is not running. Only a file the engine itself serves is
// read: an answer that points anywhere else is refused.
func (e Engines) Audio(ctx context.Context, name string, body map[string]any) ([]byte, error) {
	fn := gradioEndpoints[name]
	pkg, owned := engineOwners[name]
	if fn == nil || !owned {
		return nil, errors.New("the app has no call for this page")
	}
	raw, err := json.Marshal(body)
	if err != nil {
		return nil, errors.New("could not encode the request")
	}
	params, err := parseJSON(raw)
	if err != nil {
		return nil, errors.New("could not encode the request")
	}
	backend, err := engineBackend(ctx, e.Core, pkg, true)
	if errors.Is(err, errNotEngine) {
		return nil, errors.New(pkg + " is not installed as an engine")
	}
	if err != nil {
		return nil, errors.New(shortError(err))
	}
	// files is nil: result URLs come back as proxy URLs, whatever Settings > Generated files says.
	route := &gradioRoute{core: e.Core, auth: e.Auth, root: e.Root, publicDir: filepath.Join(e.Root, "frontend", "public"),
		backend: backend, engine: pkg}
	call := &gradioCall{route: route, ctx: ctx}
	result, err := fn(call, params)
	if err != nil {
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		logEngineTail(context.WithoutCancel(ctx), e.Core, pkg)
		return nil, errors.New("the engine failed (its log is on the engine's page): " + shortError(err))
	}
	text, ok := stringifyJSON(result)
	var answer any
	if !ok || json.Unmarshal([]byte(text), &answer) != nil {
		return nil, errors.New("the engine's answer could not be read")
	}
	address := audioAddress(answer)
	if rest, ok := strings.CutPrefix(address, fileURLPrefix(FileModeProxy, backend, pkg)); ok {
		address = backend + rest
	}
	if !strings.HasPrefix(address, backend) && !strings.HasPrefix(address, "data:") {
		return nil, errors.New("the engine's answer has no audio file")
	}
	return fetchEngineAudio(ctx, backend, address)
}

// fetchEngineAudio reads the audio at an address Generate has checked: a data: URI, or a file the
// engine serves. Redirects are not followed and no more than a clip may be is read.
func fetchEngineAudio(ctx context.Context, backend, address string) ([]byte, error) {
	failed := errors.New("reading the engine's audio failed")
	if strings.HasPrefix(address, "data:") {
		data, err := decodeDataURL(address)
		if err != nil {
			return nil, failed
		}
		return data, nil
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, address, nil)
	if err != nil {
		return nil, failed
	}
	client := *fileFetchClient("", backend)
	client.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	resp, err := client.Do(req)
	if err != nil {
		return nil, failed
	}
	defer resp.Body.Close()
	data, err := io.ReadAll(io.LimitReader(resp.Body, mcp.MaxAudioBytes+1))
	if err != nil || resp.StatusCode != http.StatusOK {
		return nil, failed
	}
	return data, nil
}

// audioAddress is where the audio of an engine's answer is: the "audio" of the history item the
// page would file (the answer itself, its "history", or the first of a list of chunks).
func audioAddress(answer any) string {
	switch v := answer.(type) {
	case []any:
		if len(v) > 0 {
			return audioAddress(v[0])
		}
	case map[string]any:
		if h, ok := v["history"]; ok {
			return audioAddress(h)
		}
		switch a := v["audio"].(type) {
		case string:
			return a
		case map[string]any:
			u, _ := a["url"].(string)
			return u
		}
	}
	return ""
}

func shortError(err error) string {
	s := strings.Join(strings.Fields(err.Error()), " ")
	if len(s) > 200 {
		s = s[:200] + "..."
	}
	return s
}
