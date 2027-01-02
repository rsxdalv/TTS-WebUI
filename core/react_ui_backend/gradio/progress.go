package gradio

// Progress of a running call, for the React pages' generate controls.
//
// A Gradio engine reports gr.Progress on its queue while a call runs; the route's
// answer has no place for it, so it is kept here and read on the side:
//
//	POST /api/gradio/<name>          with the header X-Progress-Id: <id>
//	GET  /api/go-data/gradio-progress?id=<id> -> {running, fraction, desc}
//
// The id is a random one the page makes for itself. A description is the engine's
// own words and may quote what is being generated, so it is only given to who
// holds that id. Nothing here changes a call or its answer.

import (
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"regexp"
	"sync"

	"github.com/rsxdalv/TTS-WebUI/core/react_ui_backend/jsjson"
)

const (
	// ProgressHeader names the call's progress; ProgressPath reads it.
	ProgressHeader = "X-Progress-Id"
	ProgressPath   = "/api/go-data/gradio-progress"

	maxProgressEntries = 256
	maxProgressDesc    = 200 // characters
)

var progressID = regexp.MustCompile(`^[A-Za-z0-9-]{16,64}$`)

type callProgress struct {
	Running  bool     `json:"running"`
	Fraction *float64 `json:"fraction"` // 0 to 1, or null when the engine gave none
	Desc     string   `json:"desc"`
}

type progressBoard struct {
	mu sync.Mutex
	m  map[string]*progressEntry
}

type progressEntry struct {
	calls    int // calls running under this id
	fraction *float64
	desc     string
}

func newProgressBoard() *progressBoard { return &progressBoard{m: map[string]*progressEntry{}} }

// start makes a place for one call's progress. report records what the engine
// says, done removes the place. Both do nothing for a missing or malformed id.
func (b *progressBoard) start(id string) (report func(msg *jsjson.Object), done func()) {
	nothing, finished := func(*jsjson.Object) {}, func() {}
	if b == nil || !progressID.MatchString(id) {
		return nothing, finished
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	e := b.m[id]
	if e == nil {
		if len(b.m) >= maxProgressEntries {
			return nothing, finished
		}
		e = &progressEntry{}
		b.m[id] = e
	}
	e.calls++
	e.fraction, e.desc = nil, "" // the last call's "100 %" is not this one's
	report = func(msg *jsjson.Object) {
		fraction, desc, ok := progressOf(msg)
		if !ok {
			return
		}
		b.mu.Lock()
		defer b.mu.Unlock()
		e.fraction, e.desc = fraction, desc
	}
	done = func() {
		b.mu.Lock()
		defer b.mu.Unlock()
		if e.calls--; e.calls == 0 {
			delete(b.m, id)
		}
	}
	return report, done
}

func (b *progressBoard) get(id string) callProgress {
	b.mu.Lock()
	defer b.mu.Unlock()
	if e := b.m[id]; e != nil {
		return callProgress{Running: true, Fraction: e.fraction, Desc: e.desc}
	}
	return callProgress{}
}

func (b *progressBoard) serve(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	_ = json.NewEncoder(w).Encode(b.get(r.URL.Query().Get("id")))
}

// progressOf reads a status message's progress_data, one entry per nested
// progress bar: {progress, index, length, unit, desc}. The last is the
// innermost, the one that moves.
func progressOf(msg *jsjson.Object) (fraction *float64, desc string, ok bool) {
	if msg == nil {
		return nil, "", false
	}
	list, _ := msg.Get("progress_data").([]any)
	if len(list) == 0 {
		return nil, "", false
	}
	p, _ := list[len(list)-1].(*jsjson.Object)
	if p == nil {
		return nil, "", false
	}
	index, hasIndex := p.Get("index").(float64)
	length, _ := p.Get("length").(float64)
	if v, is := p.Get("progress").(float64); is {
		fraction = &v
	} else if hasIndex && length > 0 {
		v := index / length
		fraction = &v
	}
	if fraction != nil {
		v := math.Max(0, math.Min(1, *fraction))
		fraction = &v
	}
	desc, _ = p.Get("desc").(string)
	if desc == "" && hasIndex {
		unit, _ := p.Get("unit").(string)
		if length > 0 {
			desc = fmt.Sprintf("%.0f/%.0f %s", index, length, unit)
		} else {
			desc = fmt.Sprintf("%.0f %s", index, unit)
		}
	}
	if runes := []rune(desc); len(runes) > maxProgressDesc {
		desc = string(runes[:maxProgressDesc])
	}
	return fraction, desc, true
}
