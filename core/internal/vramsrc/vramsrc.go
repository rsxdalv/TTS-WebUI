// Package vramsrc says how much GPU memory each part of the app holds: every
// running extension, the audio.cpp server.
//
// The parts that start processes (the supervisor, the extension manager, the
// audio.cpp server) each register a named provider of Sources. Collect then
// adds up the memory of each source's whole process tree (a wrapper in front
// of python, worker processes), so the number is the engine's and not the
// launcher's.
//
// Where the numbers come from, because nvidia-smi cannot always say:
//   - Windows (WDDM): nvidia-smi prints [N/A] per process, so the performance
//     counter "GPU Process Memory" is read (PDH, no extra program).
//   - Linux: nvidia-smi --query-compute-apps.
//   - elsewhere: not measured; Result.Measured is false.
//
// What it does not know: how much of a process's memory is PyTorch's cache and
// how much is live tensors (that is inside the process). The number is what
// the process holds on the card.
package vramsrc

import (
	"context"
	"errors"
	"sort"
	"strconv"
	"strings"
	"sync"
)

// Source is one process the app started and may have given GPU memory.
type Source struct {
	// Package is the extension's package name, or the part's name ("gradio",
	// "audiocpp"). The page maps it to a display name.
	Package string `json:"package,omitempty"`
	// Name is a display name, for a source the page cannot look up.
	Name string `json:"name"`
	// Platform is what runs it: "PyTorch" (a Python process), "audio.cpp", "ONNX".
	Platform string `json:"platform"`
	PID      int    `json:"pid"`
	// Variant tells an extension's two processes apart ("shim"; "" is the Gradio
	// engine), so that one of them can be stopped.
	Variant string `json:"variant,omitempty"`
}

// Usage is a source and the memory it holds, in MB.
type Usage struct {
	Source
	VRAM float64 `json:"vram_mb"`
}

// Result is what Collect found. Measured is false when this system cannot tell
// per-process memory (then Sources have no numbers worth showing).
type Result struct {
	Measured bool
	Sources  []Usage
}

// Provider lists the sources one part currently has.
type Provider func() []Source

var (
	mu        sync.Mutex
	providers = map[string]Provider{}
)

// Set registers (or replaces) the provider of one slot; nil removes it. A part
// that is created again simply sets its slot again.
func Set(slot string, p Provider) {
	mu.Lock()
	defer mu.Unlock()
	if p == nil {
		delete(providers, slot)
		return
	}
	providers[slot] = p
}

// Sources lists every registered source, with a pid, in a steady order.
func Sources() []Source {
	mu.Lock()
	ps := make([]Provider, 0, len(providers))
	for _, p := range providers {
		ps = append(ps, p)
	}
	mu.Unlock()
	var out []Source
	for _, p := range ps {
		for _, s := range p() {
			if s.PID > 0 {
				out = append(out, s)
			}
		}
	}
	sort.SliceStable(out, func(i, j int) bool {
		if out[i].Platform != out[j].Platform {
			return out[i].Platform < out[j].Platform
		}
		if out[i].Name != out[j].Name {
			return out[i].Name < out[j].Name
		}
		return out[i].PID < out[j].PID
	})
	return out
}

// Runner runs nvidia-smi with args and returns its output.
type Runner func(ctx context.Context, args ...string) ([]byte, error)

var errUnsupported = errors.New("per-process GPU memory is not available on this system")

// Collect measures every registered source. With no sources it asks nothing.
func Collect(ctx context.Context, smi Runner) Result {
	src := Sources()
	if len(src) == 0 {
		return Result{Measured: true}
	}
	perPID, err := processVRAM(ctx, smi)
	if err != nil {
		return Result{}
	}
	parents, _ := parentMap() // without it, each source counts only its own pid
	return Result{Measured: true, Sources: Aggregate(src, perPID, parents)}
}

// Aggregate adds up, for each source, the memory of its pid and of every
// process below it. A process is counted for one source only.
func Aggregate(src []Source, perPID map[int]float64, parents map[int]int) []Usage {
	children := map[int][]int{}
	for pid, ppid := range parents {
		children[ppid] = append(children[ppid], pid)
	}
	counted := map[int]bool{}
	out := make([]Usage, 0, len(src))
	for _, s := range src {
		var total float64
		queue := []int{s.PID}
		for len(queue) > 0 {
			pid := queue[0]
			queue = queue[1:]
			if counted[pid] {
				continue
			}
			counted[pid] = true
			total += perPID[pid]
			queue = append(queue, children[pid]...)
		}
		out = append(out, Usage{Source: s, VRAM: total})
	}
	return out
}

// ParseComputeApps reads the csv of
//
//	nvidia-smi --query-compute-apps=pid,used_memory --format=csv,noheader,nounits
//
// A "[N/A]" or "N/A" amount (WDDM) is left out.
func ParseComputeApps(csv string) map[int]float64 {
	out := map[int]float64{}
	for _, line := range strings.Split(csv, "\n") {
		f := strings.Split(strings.TrimSpace(line), ",")
		if len(f) != 2 {
			continue
		}
		pid, err := strconv.Atoi(strings.TrimSpace(f[0]))
		if err != nil {
			continue
		}
		mb, err := strconv.ParseFloat(strings.TrimSpace(f[1]), 64)
		if err != nil {
			continue
		}
		out[pid] += mb
	}
	return out
}
