package react_ui_backend

import (
	"context"
	"os"
	"path/filepath"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/mcp"
	"github.com/rsxdalv/TTS-WebUI/core/react_ui_backend/gradio"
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
		pkg, owned := gradio.Owner(name)
		if !owned {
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

// Generate makes the page's call and reads the audio file of the answer (gradio.Engines.Audio).
func (e enginePages) Generate(ctx context.Context, page mcp.Page, body map[string]any) ([]byte, error) {
	engines := gradio.Engines{Root: e.root, Auth: e.auth, Core: e.core.do}
	return engines.Audio(ctx, page.Route, body)
}
