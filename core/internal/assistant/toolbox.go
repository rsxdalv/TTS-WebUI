package assistant

import (
	"context"
	"crypto/rand"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync"

	sdk "github.com/modelcontextprotocol/go-sdk/mcp"
)

// AllowedTools is the tool allowlist (the equivalent of lib/tool-policy.ts in
// apps/assistant): a tool the MCP server gains later is off for the assistant
// until it is listed here and its result handling is decided.
var AllowedTools = []string{"list_models", "generate_speech", "list_capabilities", "describe_capability", "run_capability"}

// AudioURLPrefix is where the browser fetches a saved clip (see the route).
const AudioURLPrefix = "/api/go-data/assistant/audio/"

var audioID = regexp.MustCompile(`^[0-9a-f]{16}\.wav$`)

// AudioStore keeps the clips the assistant generated, so the chat can play
// them again after a reload. It holds the newest Keep files.
type AudioStore struct {
	Dir  string
	Keep int
	mu   sync.Mutex
}

// Save writes a clip and returns its id (the file name).
func (s *AudioStore) Save(wav []byte) (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := os.MkdirAll(s.Dir, 0o755); err != nil {
		return "", err
	}
	var raw [8]byte
	if _, err := rand.Read(raw[:]); err != nil {
		return "", err
	}
	id := hex.EncodeToString(raw[:]) + ".wav"
	if err := os.WriteFile(filepath.Join(s.Dir, id), wav, 0o644); err != nil {
		return "", err
	}
	s.prune()
	return id, nil
}

// Path is the file of a saved clip; ok is false for anything that is not a
// clip id (no path elements get through).
func (s *AudioStore) Path(id string) (string, bool) {
	if !audioID.MatchString(id) {
		return "", false
	}
	return filepath.Join(s.Dir, id), true
}

func (s *AudioStore) prune() {
	keep := s.Keep
	if keep <= 0 {
		keep = 100
	}
	entries, err := os.ReadDir(s.Dir)
	if err != nil {
		return
	}
	type file struct {
		name string
		mod  int64
	}
	var files []file
	for _, e := range entries {
		if e.IsDir() || !audioID.MatchString(e.Name()) {
			continue
		}
		if info, err := e.Info(); err == nil {
			files = append(files, file{e.Name(), info.ModTime().UnixNano()})
		}
	}
	if len(files) <= keep {
		return
	}
	slices.SortFunc(files, func(a, b file) int { return int(b.mod - a.mod) })
	for _, f := range files[keep:] {
		_ = os.Remove(filepath.Join(s.Dir, f.name))
	}
}

// WAVSeconds is the length of a PCM WAV file, or 0 when the header is not one.
func WAVSeconds(wav []byte) float64 {
	if len(wav) < 12 || string(wav[:4]) != "RIFF" || string(wav[8:12]) != "WAVE" {
		return 0
	}
	var byteRate uint32
	pos := 12
	for pos+8 <= len(wav) {
		id := string(wav[pos : pos+4])
		size := int(binary.LittleEndian.Uint32(wav[pos+4 : pos+8]))
		body := pos + 8
		switch id {
		case "fmt ":
			if body+12 <= len(wav) {
				byteRate = binary.LittleEndian.Uint32(wav[body+8 : body+12])
			}
		case "data":
			if byteRate == 0 {
				return 0
			}
			if size > len(wav)-body || size < 0 { // streamed files carry a bogus size
				size = len(wav) - body
			}
			return float64(size) / float64(byteRate)
		}
		pos = body + size + size%2
	}
	return 0
}

// ClipInfo is what the History entry of a clip records about how it was made.
type ClipInfo struct {
	Text  string
	Model string
	Voice string
	Speed float64
}

// HistorySaver stores a clip in the Outputs history and returns the folder it
// went to (outputs/<name>). It is the host's: this package does not know the
// History layout.
type HistorySaver func(wav []byte, c ClipInfo) (folder string, err error)

// clipInfoOf reads the arguments of a generate_speech call, or of a run_capability call (its
// prompt is the text, its id the model, and its speed parameter the speed).
func clipInfoOf(args map[string]any) ClipInfo {
	str := func(k string) string { s, _ := args[k].(string); return s }
	speed, _ := args["speed"].(float64)
	if p, ok := args["params"].(map[string]any); ok && speed == 0 {
		speed, _ = p["speed"].(float64)
	}
	text, model := str("text"), str("model")
	if text == "" {
		text = str("prompt")
	}
	if model == "" {
		model = str("id")
	}
	return ClipInfo{Text: text, Model: model, Voice: str("voice"), Speed: speed}
}

// MCPToolbox exposes the tools of an MCP server (here: this app's own, over an
// in-memory pipe) to the model. Audio never goes to the model: it is saved and
// the model reads a one-line note with the clip id; the browser gets the clip.
type MCPToolbox struct {
	cs    *sdk.ClientSession
	ss    *sdk.ServerSession
	defs  []ToolDef
	audio *AudioStore
	// History, when set, saves every clip to the Outputs history as it is made.
	History HistorySaver
}

// OpenMCP connects to srv in memory and lists its allowed tools. Close it when
// the run is over.
func OpenMCP(ctx context.Context, srv *sdk.Server, audio *AudioStore, allow []string) (*MCPToolbox, error) {
	ct, st := sdk.NewInMemoryTransports()
	ss, err := srv.Connect(ctx, st, nil)
	if err != nil {
		return nil, fmt.Errorf("starting the MCP server: %w", err)
	}
	client := sdk.NewClient(&sdk.Implementation{Name: "tts-webui-assistant", Version: "1"}, nil)
	cs, err := client.Connect(ctx, ct, nil)
	if err != nil {
		_ = ss.Close()
		return nil, fmt.Errorf("connecting to the MCP server: %w", err)
	}
	res, err := cs.ListTools(ctx, nil)
	if err != nil {
		_ = cs.Close()
		_ = ss.Close()
		return nil, fmt.Errorf("listing the MCP tools: %w", err)
	}
	t := &MCPToolbox{cs: cs, ss: ss, audio: audio}
	for _, tool := range res.Tools {
		if !slices.Contains(allow, tool.Name) {
			continue
		}
		schema, _ := json.Marshal(tool.InputSchema)
		t.defs = append(t.defs, ToolDef{Name: tool.Name, Description: tool.Description, Schema: schema})
	}
	slices.SortFunc(t.defs, func(a, b ToolDef) int { return strings.Compare(a.Name, b.Name) })
	return t, nil
}

// Close ends the in-memory session.
func (t *MCPToolbox) Close() {
	_ = t.cs.Close()
	_ = t.ss.Close()
}

func (t *MCPToolbox) Defs() []ToolDef { return t.defs }

func (t *MCPToolbox) Call(ctx context.Context, name string, input json.RawMessage) ToolResult {
	if !slices.ContainsFunc(t.defs, func(d ToolDef) bool { return d.Name == name }) {
		return ToolResult{Text: fmt.Sprintf("unknown tool %q", name), IsError: true}
	}
	var args map[string]any
	if s := strings.TrimSpace(string(input)); s != "" && s != "null" {
		if err := json.Unmarshal(input, &args); err != nil {
			return ToolResult{Text: "the tool arguments must be a JSON object", IsError: true}
		}
	}
	res, err := t.cs.CallTool(ctx, &sdk.CallToolParams{Name: name, Arguments: args})
	if err != nil {
		if errors.Is(err, context.Canceled) {
			return ToolResult{Text: "cancelled", IsError: true}
		}
		return ToolResult{Text: "the tool call failed: " + clean(err.Error()), IsError: true}
	}
	out := ToolResult{IsError: res.IsError}
	var parts []string
	for _, c := range res.Content {
		switch v := c.(type) {
		case *sdk.TextContent:
			parts = append(parts, v.Text)
		case *sdk.AudioContent:
			id, err := t.audio.Save(v.Data)
			if err != nil {
				parts = append(parts, "[an audio clip was generated but could not be saved]")
				out.IsError = true
				continue
			}
			secs := WAVSeconds(v.Data)
			ref := AudioRef{ID: id, URL: AudioURLPrefix + id, MIME: v.MIMEType, Seconds: secs, Bytes: len(v.Data)}
			note := fmt.Sprintf("[audio clip %s: %.1f s, %d KiB; it is shown to the user in the chat and can be played there", id, secs, len(v.Data)>>10)
			if t.History != nil {
				if folder, err := t.History(v.Data, clipInfoOf(args)); err != nil {
					note += "; saving it to the Outputs history failed: " + clean(err.Error())
				} else {
					ref.History = folder
					note += "; it was also saved to the Outputs history"
				}
			}
			out.Audio = append(out.Audio, ref)
			parts = append(parts, note+"]")
		}
	}
	out.Text = strings.Join(parts, "\n")
	return out
}
