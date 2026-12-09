package react_ui_backend

// The audio the MCP speech-to-text tools can name (mcp.Clips): the assistant's own clips, and
// the clips of the Outputs history (outputs/<name>/<name>.wav). A name is one path element and
// never a path.

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/assistant"
)

// maxClipBytes is the largest clip a speech-to-text run takes (the platform's own limit).
const maxClipBytes = 48 << 20

type appClips struct {
	store   *assistant.AudioStore
	outputs string
}

// Recent lists up to 6 of the assistant's clips and 6 of the history, newest first in each.
func (c appClips) Recent(context.Context) []string {
	const each = 6
	var made []string
	if entries, err := os.ReadDir(c.store.Dir); err == nil {
		type file struct {
			name string
			mod  int64
		}
		var files []file
		for _, e := range entries {
			if _, ok := c.store.Path(e.Name()); !ok {
				continue
			}
			if info, err := e.Info(); err == nil {
				files = append(files, file{e.Name(), info.ModTime().UnixNano()})
			}
		}
		slices.SortFunc(files, func(a, b file) int { return int(b.mod - a.mod) })
		for i := 0; i < len(files) && i < each; i++ {
			made = append(made, files[i].name)
		}
	}
	// History folders start with their time, so the last names are the newest.
	entries, err := os.ReadDir(c.outputs)
	if err != nil {
		return made
	}
	n := 0
	for i := len(entries) - 1; i >= 0 && n < each; i-- {
		name := entries[i].Name()
		if !entries[i].IsDir() || !strings.HasPrefix(name, "20") {
			continue
		}
		if _, err := os.Stat(filepath.Join(c.outputs, name, name+".wav")); err == nil {
			made = append(made, name)
			n++
		}
	}
	return made
}

func (c appClips) Open(_ context.Context, name string) ([]byte, error) {
	unknown := fmt.Errorf("there is no clip %q; describe_capability lists the newest", name)
	path, ok := c.store.Path(name)
	if !ok {
		if name == "" || name == "." || name == ".." || strings.ContainsAny(name, `/\:`) {
			return nil, unknown
		}
		path = filepath.Join(c.outputs, name, name+".wav")
	}
	f, err := os.Open(path)
	if err != nil {
		return nil, unknown
	}
	defer f.Close()
	b, err := io.ReadAll(io.LimitReader(f, maxClipBytes+1))
	if err != nil {
		return nil, errors.New("the clip could not be read")
	}
	if len(b) > maxClipBytes {
		return nil, fmt.Errorf("the clip is larger than %d MB", maxClipBytes>>20)
	}
	return b, nil
}
