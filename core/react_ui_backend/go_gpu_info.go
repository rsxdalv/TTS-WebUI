package react_ui_backend

// GPU Info (formerly the Gradio tab extension_gpu_info) in Go, from nvidia-smi, so the page works with
// no Python and no Gradio. The answer is the array of get_gpu_info: one object
// per GPU with the same keys the page reads.
//
// What nvidia-smi cannot know is filled with neutral values: torch_version is
// "" (no torch in the Go core), used_vram and cached_vram are 0 (they were this
// Python process's torch allocations), multi_processor_count is 0.
// used_vram_total is the memory in use on the device, from nvidia-smi.
// No NVIDIA GPU or no nvidia-smi answers [] (what torch did without CUDA).

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"os"
	"os/exec"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/vramsrc"
)

func init() {
	RegisterClaim(Claim{
		Switch:   "go-gpu-info",
		Patterns: []string{"GET /api/go-data/gpu-info"},
		Handler:  func(Deps) http.Handler { return newGPUInfo(nvidiaSMI) },
	})
}

const gpuQuery = "index,name,memory.total,memory.used,temperature.gpu,power.draw,utilization.gpu,compute_cap"

// smiRunner runs nvidia-smi with args and returns stdout.
type smiRunner func(ctx context.Context, args ...string) ([]byte, error)

func findNvidiaSMI() string {
	if p, err := exec.LookPath("nvidia-smi"); err == nil {
		return p
	}
	for _, p := range []string{
		`C:\Windows\System32\nvidia-smi.exe`,
		`C:\Program Files\NVIDIA Corporation\NVSMI\nvidia-smi.exe`,
		"/usr/bin/nvidia-smi",
		"/usr/local/nvidia/bin/nvidia-smi",
	} {
		if st, err := os.Stat(p); err == nil && st.Mode().IsRegular() {
			return p
		}
	}
	return ""
}

func nvidiaSMI(ctx context.Context, args ...string) ([]byte, error) {
	exe := findNvidiaSMI()
	if exe == "" {
		return nil, exec.ErrNotFound
	}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	var out bytes.Buffer
	cmd := exec.CommandContext(ctx, exe, args...)
	cmd.Stdout = &out
	if err := cmd.Run(); err != nil {
		return nil, err
	}
	return out.Bytes(), nil
}

// gpuInfoCache keeps the last answer for a second: the page polls every 2 s
// and several tabs may poll at once.
type gpuInfoCache struct {
	mu      sync.Mutex
	at      time.Time
	value   []map[string]any
	cudaAt  time.Time
	cudaVer string
	sources sourcesCache
}

var cudaVersionRE = regexp.MustCompile(`CUDA Version:\s*([0-9.]+)`)

func (c *gpuInfoCache) get(ctx context.Context, run smiRunner) []map[string]any {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.value != nil && time.Since(c.at) < time.Second {
		return c.value
	}
	if time.Since(c.cudaAt) > time.Minute {
		c.cudaAt = time.Now()
		if out, err := run(ctx); err == nil {
			if m := cudaVersionRE.FindSubmatch(out); m != nil {
				c.cudaVer = string(m[1])
			}
		}
	}
	out, err := run(ctx, "--query-gpu="+gpuQuery, "--format=csv,noheader,nounits")
	c.value = []map[string]any{}
	if err == nil {
		c.value = parseGPUCSV(string(out), c.cudaVer)
		c.sources.attach(c.value, run)
	}
	c.at = time.Now()
	return c.value
}

// sourcesFirstWait is how long the first request waits for the first
// measurement. The first read of the Windows counter takes about a second (more
// on a busy machine), and the GPU line must not wait for that; later requests
// never wait.
var sourcesFirstWait = 400 * time.Millisecond

const sourcesRefresh = 2 * time.Second

// sourcesCache measures what the app's own processes hold in the background and
// keeps the last answer: stale for a moment is fine, a slow request is not.
type sourcesCache struct {
	mu   sync.Mutex
	res  vramsrc.Result
	at   time.Time
	have bool
	busy chan struct{} // closed when the running measurement ends; nil when idle
}

func (c *sourcesCache) latest(run smiRunner) (vramsrc.Result, bool) {
	c.mu.Lock()
	if c.busy == nil && (!c.have || time.Since(c.at) >= sourcesRefresh) {
		done := make(chan struct{})
		c.busy = done
		go func() {
			ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
			defer cancel()
			res := vramsrc.Collect(ctx, vramsrc.Runner(run))
			c.mu.Lock()
			c.res, c.at, c.have, c.busy = res, time.Now(), true, nil
			c.mu.Unlock()
			close(done)
		}()
	}
	done, have := c.busy, c.have
	c.mu.Unlock()
	if !have && done != nil {
		select {
		case <-done:
		case <-time.After(sourcesFirstWait):
		}
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.res, c.have
}

// attach adds what the app's own processes hold (the Gradio host, each running
// extension, audio.cpp): "sources", and their sum as used_vram.
// "sources_measured" says whether this system could tell; when it could not,
// used_vram stays 0 and the page says "not measured". Until the first
// measurement is in, neither key is there. It is done for a single GPU only:
// the counters do not say which card a process used, and a wrong split is worse
// than none.
func (c *sourcesCache) attach(gpus []map[string]any, run smiRunner) {
	if len(gpus) != 1 {
		return
	}
	res, ok := c.latest(run)
	if !ok {
		return
	}
	gpus[0]["sources_measured"] = res.Measured
	if !res.Measured {
		return
	}
	sources := res.Sources
	if sources == nil {
		sources = []vramsrc.Usage{}
	}
	var total float64
	for _, u := range sources {
		total += u.VRAM
	}
	gpus[0]["sources"] = sources
	gpus[0]["used_vram"] = total
}

// num reads a nvidia-smi number; "[N/A]", "N/A" and junk are 0.
func num(s string) float64 {
	f, err := strconv.ParseFloat(strings.TrimSpace(s), 64)
	if err != nil {
		return 0
	}
	return f
}

// parseGPUCSV turns the csv of gpuQuery into the get_gpu_info objects.
func parseGPUCSV(csv, cudaVersion string) []map[string]any {
	out := []map[string]any{}
	for _, line := range strings.Split(strings.TrimSpace(csv), "\n") {
		f := strings.Split(line, ",")
		if len(f) != 8 {
			continue
		}
		capab := []float64{0, 0}
		if parts := strings.SplitN(strings.TrimSpace(f[7]), ".", 2); len(parts) == 2 {
			capab = []float64{num(parts[0]), num(parts[1])}
		}
		out = append(out, map[string]any{
			"idx":                   int(num(f[0])),
			"name":                  strings.TrimSpace(f[1]),
			"vram":                  num(f[2]),
			"used_vram_total":       num(f[3]),
			"used_vram":             0,
			"cached_vram":           0,
			"temperature":           num(f[4]),
			"power_draw":            num(f[5]),
			"utilization":           num(f[6]),
			"cuda_capabilities":     capab,
			"cuda_version":          cudaVersion,
			"torch_version":         "",
			"multi_processor_count": 0,
		})
	}
	return out
}

func newGPUInfo(run smiRunner) http.Handler {
	cache := &gpuInfoCache{}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		_ = json.NewEncoder(w).Encode(cache.get(r.Context(), run))
	})
}
