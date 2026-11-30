package onnx

import (
	"context"
	"errors"
	"os"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform"
)

func TestRemoveRuntimeKeepsTheModelsAndInstallRepairsIt(t *testing.T) {
	d := newOnDemand(t)
	ctx := context.Background()
	emit, _ := collect()
	if err := d.p.RemoveRuntime(ctx, emit); !errors.Is(err, ErrNoRuntime) {
		t.Fatalf("nothing installed yet: %v", err)
	}
	m, ok := d.p.InstallModel(ctx, d.spec("kitten-micro-en-v0_8.tar.bz2", d.micro), emit) // installs the engine first
	if !ok || !d.p.Status(ctx).Ready {
		t.Fatal("install")
	}
	// a second engine in runtimes/ goes with it
	if err := d.p.InstallEngine(ctx, "v2.0.3", emit); err != nil {
		t.Fatal(err)
	}
	if err := d.p.RemoveRuntime(ctx, emit); err != nil {
		t.Fatal(err)
	}
	if d.p.Status(ctx).Ready {
		t.Error("still ready after the runtime was removed")
	}
	for _, gone := range []string{d.p.RuntimeDir(), d.p.EngineDir("v2.0.3"), d.p.stateFile()} {
		if _, err := os.Stat(gone); !os.IsNotExist(err) {
			t.Errorf("%s is still there", gone)
		}
	}
	if _, err := os.Stat(d.p.ModelDir(m)); err != nil {
		t.Error("the model's files were removed with the runtime:", err)
	}
	if got := d.p.UserModels(); len(got) != 1 || got[0].Package != m.Package {
		t.Errorf("the model is still known: %v", got)
	}
	if err := d.p.RemoveRuntime(ctx, emit); !errors.Is(err, ErrNoRuntime) {
		t.Errorf("removed twice: %v", err)
	}
	if err := d.p.Install(ctx, emit); err != nil || !d.p.Status(ctx).Ready {
		t.Fatalf("install again: %v", err)
	}
	if es := d.p.EntryStatus(ctx, platform.Entry{Package: m.Package}); !es.Installed {
		t.Errorf("the model works again with the runtime: %+v", es)
	}
}

// The route removes the runtime and says so plainly when there is none, and the engine list then calls the
// models not installed (they need the runtime) while their files stay.
func TestHandlerRemovesTheRuntime(t *testing.T) {
	f, h := setup(t)
	if w := call(h, "GET", "/api/onnx/uninstall-runtime", "", "tok"); w.Code != 405 {
		t.Errorf("GET: %d", w.Code)
	}
	if w := call(h, "POST", "/api/onnx/uninstall-runtime", "{}", ""); w.Code != 403 {
		t.Errorf("no token: %d", w.Code)
	}
	if w := call(h, "POST", "/api/onnx/uninstall-runtime", "{}", "tok"); w.Code != 200 || !strings.Contains(w.Body.String(), `"removed":true`) {
		t.Fatalf("remove: %d %s", w.Code, w.Body)
	}
	if f.p.Status(context.Background()).Ready {
		t.Error("still ready")
	}
	if w := call(h, "POST", "/api/onnx/uninstall-runtime", "{}", "tok"); w.Code != 404 {
		t.Errorf("a second time: %d %s", w.Code, w.Body)
	}
	w := call(h, "GET", "/api/onnx/engines", "", "tok")
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"installed":false`) || !strings.Contains(w.Body.String(), `"platform_ready":false`) {
		t.Errorf("engines after: %d %s", w.Code, w.Body)
	}
}
