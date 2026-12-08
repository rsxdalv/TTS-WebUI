package react_ui_backend

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/mcp"
)

// enginePages is the MCP server's view of the Python extensions (mcp.PageSource): the same pages the
// menu shows (extPages), and for a run the same /api/gradio/<name> mapping the page's own Generate
// button reaches, called in process. It starts the engine if it is not running, as the page does.
type enginePages struct {
	root string
	auth string
	core *Core
}

// Pages lists the installed pages whose generate call is an engine's api name.
func (e enginePages) Pages(context.Context) ([]mcp.Page, error) {
	pages := &extPages{root: e.root}
	mods := &extModules{root: e.root}
	var out []mcp.Page
	for _, entry := range pages.read() {
		gen := entry.Ext["generate"]
		name, isEngine := strings.CutPrefix(gen.URL, "/api/gradio/")
		if !isEngine {
			continue
		}
		pkg, owned := engineOwners[name]
		if !owned || gradioEndpoints[name] == nil {
			continue
		}
		dir, ok := mods.resolveDir(entry.Dir)
		if !ok {
			continue
		}
		file, ok := resolveInside(dir, entry.Page)
		if !ok {
			continue
		}
		data, err := os.ReadFile(file)
		if err != nil {
			continue
		}
		st, err := os.Stat(filepath.Join(e.root, extVenvsDir, pkg))
		_, needsLoad := entry.Ext["load_model"]
		out = append(out, mcp.Page{
			NeedsLoad: needsLoad,
			ID:        entry.ID, Name: entry.Name, Route: name, Omit: gen.Omit, JSON: data,
			Speech: entry.Nav != nil && entry.Nav.Group == "Text-to-Speech",
			Ready:  err == nil && st.IsDir(),
		})
	}
	return out, nil
}

// Generate makes the page's call and reads the audio file of the answer. Only a file the engine
// itself serves is read: an answer that points anywhere else is refused.
func (e enginePages) Generate(ctx context.Context, page mcp.Page, body map[string]any) ([]byte, error) {
	fn := gradioEndpoints[page.Route]
	pkg, owned := engineOwners[page.Route]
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
	backend, err := engineBackend(ctx, e.core, pkg, true)
	if errors.Is(err, errNotEngine) {
		return nil, errors.New(pkg + " is not installed as an engine")
	}
	if err != nil {
		return nil, errors.New(shortError(err))
	}
	// files is nil: result URLs come back as proxy URLs, whatever Settings > Generated files says.
	route := &gradioRoute{core: e.core, auth: e.auth, root: e.root, publicDir: filepath.Join(e.root, "frontend", "public"),
		backend: backend, engine: pkg}
	call := &gradioCall{route: route, ctx: ctx}
	result, err := fn(call, params)
	if err != nil {
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		logEngineTail(context.WithoutCancel(ctx), e.core, pkg)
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
