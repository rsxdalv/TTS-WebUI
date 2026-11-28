package react_ui_backend

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http/httptest"
	"os"
	"runtime"
	"strings"
	"testing"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/vramsrc"
)

func TestParseGPUCSV(t *testing.T) {
	got := parseGPUCSV("0, NVIDIA GeForce GTX 1070, 8192, 457, 27, 8.29, 1, 6.1\n1, Tesla T4, 15360, [N/A], N/A, [N/A], 0, 7.5\nbroken line\n", "12.4")
	if len(got) != 2 {
		t.Fatalf("%v", got)
	}
	g := got[0]
	if g["name"] != "NVIDIA GeForce GTX 1070" || g["vram"] != 8192.0 || g["used_vram_total"] != 457.0 || g["power_draw"] != 8.29 || g["cuda_version"] != "12.4" {
		t.Fatalf("%v", g)
	}
	if c := g["cuda_capabilities"].([]float64); c[0] != 6 || c[1] != 1 {
		t.Fatalf("capability %v", c)
	}
	if got[1]["used_vram_total"] != 0.0 || got[1]["temperature"] != 0.0 {
		t.Fatalf("N/A must be 0: %v", got[1])
	}
	// The keys of get_gpu_info, all present.
	for _, k := range []string{"torch_version", "cuda_version", "vram", "name", "cuda_capabilities", "used_vram", "used_vram_total", "cached_vram", "idx", "multi_processor_count", "temperature", "power_draw", "utilization"} {
		if _, ok := g[k]; !ok {
			t.Errorf("missing key %s", k)
		}
	}
}

func TestGPUInfoWithoutNvidiaSMI(t *testing.T) {
	h := newGPUInfo(func(context.Context, ...string) ([]byte, error) { return nil, errors.New("not found") })
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest("GET", "/x", nil))
	if w.Code != 200 || strings.TrimSpace(w.Body.String()) != "[]" {
		t.Fatalf("%d %q", w.Code, w.Body)
	}
}

func TestGPUInfoCalls(t *testing.T) {
	calls := 0
	h := newGPUInfo(func(_ context.Context, args ...string) ([]byte, error) {
		calls++
		if len(args) == 0 {
			return []byte("| NVIDIA-SMI 582.66   Driver Version: 582.66   CUDA Version: 13.0 |"), nil
		}
		return []byte("0, X, 100, 10, 30, 5, 2, 8.6\n"), nil
	})
	for i := 0; i < 3; i++ {
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest("GET", "/x", nil))
		if !strings.Contains(w.Body.String(), `"cuda_version":"13.0"`) {
			t.Fatalf("%s", w.Body)
		}
	}
	if calls != 2 {
		t.Fatalf("a burst of requests must reuse the answer, calls=%d", calls)
	}
}

func gpuInfoRunner(pid int, gpuRows string) smiRunner {
	return func(_ context.Context, args ...string) ([]byte, error) {
		switch {
		case len(args) == 0:
			return []byte("CUDA Version: 13.0"), nil
		case strings.HasPrefix(args[0], "--query-compute-apps"):
			return []byte(fmt.Sprintf("%d, 321\n", pid)), nil // read on Linux; Windows reads the counter
		}
		return []byte(gpuRows), nil
	}
}

func TestGPUInfoSources(t *testing.T) {
	pid := os.Getpid()
	vramsrc.Set("test", func() []vramsrc.Source {
		return []vramsrc.Source{{Package: "tts_webui_extension.demo", Name: "demo", Platform: "PyTorch", PID: pid}}
	})
	// The first read of the Windows counter is slow; the test waits for it.
	before := sourcesFirstWait
	sourcesFirstWait = 30 * time.Second
	t.Cleanup(func() { vramsrc.Set("test", nil); sourcesFirstWait = before })

	w := httptest.NewRecorder()
	newGPUInfo(gpuInfoRunner(pid, "0, X, 8192, 100, 30, 5, 2, 8.6\n")).ServeHTTP(w, httptest.NewRequest("GET", "/x", nil))
	var got []map[string]any
	if err := json.Unmarshal(w.Body.Bytes(), &got); err != nil || len(got) != 1 {
		t.Fatalf("%v %s", err, w.Body)
	}
	g := got[0]
	if measured, _ := g["sources_measured"].(bool); !measured {
		t.Skip("this system cannot tell per-process GPU memory")
	}
	srcs, _ := g["sources"].([]any)
	if len(srcs) != 1 {
		t.Fatalf("sources: %v", g["sources"])
	}
	src := srcs[0].(map[string]any)
	if src["package"] != "tts_webui_extension.demo" || src["platform"] != "PyTorch" || int(src["pid"].(float64)) != pid {
		t.Fatalf("source: %v", src)
	}
	if g["used_vram"] != src["vram_mb"] {
		t.Fatalf("used_vram %v is not the sum of the sources %v", g["used_vram"], src["vram_mb"])
	}
	if runtime.GOOS == "linux" && src["vram_mb"] != 321.0 {
		t.Fatalf("vram_mb %v, want what nvidia-smi said", src["vram_mb"])
	}
}

// Two cards: the counters do not say which card a process used, so no split is made.
func TestGPUInfoSourcesNeedOneGPU(t *testing.T) {
	vramsrc.Set("test", func() []vramsrc.Source { return []vramsrc.Source{{Name: "x", PID: os.Getpid()}} })
	t.Cleanup(func() { vramsrc.Set("test", nil) })
	w := httptest.NewRecorder()
	newGPUInfo(gpuInfoRunner(os.Getpid(), "0, A, 8192, 1, 30, 5, 2, 8.6\n1, B, 8192, 2, 30, 5, 2, 8.6\n")).ServeHTTP(w, httptest.NewRequest("GET", "/x", nil))
	if strings.Contains(w.Body.String(), "sources") {
		t.Fatalf("two GPUs must carry no sources: %s", w.Body)
	}
}

// A slow first measurement must not hold the request: the answer comes without
// the source keys, and a later request has them.
func TestGPUInfoFirstRequestDoesNotWaitForSources(t *testing.T) {
	gate := make(chan struct{})
	vramsrc.Set("slow", func() []vramsrc.Source {
		<-gate
		return []vramsrc.Source{{Name: "x", PID: os.Getpid()}}
	})
	before := sourcesFirstWait
	sourcesFirstWait = 20 * time.Millisecond
	t.Cleanup(func() { close(gate); vramsrc.Set("slow", nil); sourcesFirstWait = before })

	h := newGPUInfo(gpuInfoRunner(os.Getpid(), "0, X, 8192, 100, 30, 5, 2, 8.6\n"))
	start := time.Now()
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest("GET", "/x", nil))
	if time.Since(start) > 3*time.Second {
		t.Fatalf("the first request waited %v", time.Since(start))
	}
	if strings.Contains(w.Body.String(), "sources") {
		t.Fatalf("no measurement is in yet, so no source keys: %s", w.Body)
	}
}
