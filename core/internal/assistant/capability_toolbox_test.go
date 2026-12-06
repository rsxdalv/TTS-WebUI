package assistant

import (
	"context"
	"encoding/json"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/mcp"
)

// sfxProvider is one fake sound-effect model: nothing runs, it returns a short silent WAV.
type sfxProvider struct{}

func (sfxProvider) Name() string { return "fake" }
func (sfxProvider) List(context.Context) ([]mcp.Capability, error) {
	return []mcp.Capability{{ID: "sfx1", Kind: "sfx", Engine: "fake engine", Name: "Fake SFX", Summary: "a fake model", Ready: true}}, nil
}
func (p sfxProvider) Describe(ctx context.Context, id string) (mcp.Detail, error) {
	caps, _ := p.List(ctx)
	hi := 30.0
	return mcp.Detail{Capability: caps[0], PromptLabel: "the sound", Params: []mcp.Param{{Name: "duration_sec", Type: "float", Max: &hi}}}, nil
}
func (sfxProvider) Run(context.Context, string, mcp.RunRequest) (mcp.RunResult, error) {
	return mcp.RunResult{WAV: wavOf(1)}, nil
}

// The capability tools through the toolbox: the model sees three small tools and short notes, the
// clip goes to the browser and, when the user chose to keep clips, to the History with the prompt
// and the capability id.
func TestCapabilityToolsThroughTheToolbox(t *testing.T) {
	audio := &AudioStore{Dir: t.TempDir(), Keep: 5}
	tb, err := OpenMCP(context.Background(), mcp.NewWith(nil, mcp.Options{Providers: []mcp.Provider{sfxProvider{}}}), audio, AllowedTools)
	if err != nil {
		t.Fatal(err)
	}
	defer tb.Close()
	var saved []ClipInfo
	tb.History = func(wav []byte, c ClipInfo) (string, error) { saved = append(saved, c); return "outputs/x", nil }

	var names []string
	for _, d := range tb.Defs() {
		names = append(names, d.Name)
	}
	if strings.Join(names, ",") != "describe_capability,list_capabilities,run_capability" {
		t.Fatalf("tools = %v", names)
	}
	ctx := context.Background()
	if r := tb.Call(ctx, "list_capabilities", json.RawMessage(`{"kind":"sfx"}`)); r.IsError || !strings.Contains(r.Text, "fake:sfx1 | sfx | fake engine | ready") {
		t.Fatalf("list = %+v", r)
	}
	if r := tb.Call(ctx, "describe_capability", json.RawMessage(`{"id":"fake:sfx1"}`)); r.IsError || !strings.Contains(r.Text, "duration_sec (float, ..30)") {
		t.Fatalf("describe = %+v", r)
	}
	r := tb.Call(ctx, "run_capability", json.RawMessage(`{"id":"fake:sfx1","prompt":"rain on a tin roof","params":{"duration_sec":4}}`))
	if r.IsError || len(r.Audio) != 1 || strings.Contains(r.Text, "UklG") || !strings.Contains(r.Text, r.Audio[0].ID) {
		t.Fatalf("run = %+v", r)
	}
	if len(saved) != 1 || saved[0].Text != "rain on a tin roof" || saved[0].Model != "fake:sfx1" {
		t.Fatalf("history got %+v", saved)
	}
	if r := tb.Call(ctx, "run_capability", json.RawMessage(`{"id":"fake:sfx1","prompt":"x","params":{"duration_sec":99}}`)); !r.IsError || len(r.Audio) != 0 {
		t.Fatalf("a parameter out of range must be refused: %+v", r)
	}
}
