package extcatalog

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx"
)

// onnxStore is a Store whose onnx platform is already installed (platform.json,
// as Install writes it last) with one model, so the platform's own row can be
// exercised without a download.
func onnxStore(t *testing.T, withModel bool) (*Store, *onnx.Platform) {
	t.Helper()
	s, root, _ := installStore(t)
	pr, _ := paths.New(root)
	p := onnx.New(onnx.Options{Root: pr, Runtime: &onnx.Archive{URL: "https://example.invalid/rt", SHA256: strings.Repeat("0", 64)},
		Models: []onnx.Model{{Package: "onnx_fake", Dir: "fake", Title: "Fake"}}, Program: []string{"fake"}})
	if err := os.MkdirAll(p.Dir(), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(p.Dir(), "platform.json"), []byte(`{"name":"onnx","runtime":"fake"}`), 0o644); err != nil {
		t.Fatal(err)
	}
	if withModel {
		if err := os.MkdirAll(p.ModelsDir()+"/fake", 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p.ModelsDir()+"/fake/entry.json", []byte(`{}`), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	s.opts.ONNX = p
	writeFile(t, root, "extensions.json", `{"tabs":[`+entry("onnx_fake", "Fake ONNX", `"requires":["onnx"]`)+`]}`)
	return s, p
}

// The platform has a row of its own: uninstalling it is refused while an engine on it is
// installed (the removal would take the model with it), and works once the engine is gone.
func TestONNXPlatformUninstallIsRefusedWhileAnEngineNeedsIt(t *testing.T) {
	s, p := onnxStore(t, true)
	code, body := call(t, s.Handler(), "POST", Prefix+"uninstall", `{"package_name":"onnx"}`, "tok")
	if code != 400 || !strings.Contains(body, "required by onnx_fake") {
		t.Fatalf("platform removal with an engine: %d %s", code, body)
	}
	if !p.Status(context.Background()).Ready {
		t.Fatal("a refused uninstall removed the platform")
	}
	if code, out, raw := stream(t, s, `uninstall {"package_name":"onnx_fake"}`); code != 200 || !out.ok {
		t.Fatalf("engine uninstall: %d %s", code, raw)
	}
	if !p.Status(context.Background()).Ready {
		t.Error("removing the engine removed the platform")
	}
	if code, out, raw := stream(t, s, `uninstall {"package_name":"onnx"}`); code != 200 || !out.ok {
		t.Fatalf("platform uninstall: %d %s", code, raw)
	}
	if _, err := os.Stat(p.Dir()); err == nil {
		t.Error("platforms/onnx is still there")
	}
	if code, body := call(t, s.Handler(), "POST", Prefix+"uninstall", `{"package_name":"onnx"}`, "tok"); code != 400 || !strings.Contains(body, "not installed") {
		t.Errorf("second uninstall: %d %s", code, body)
	}
}

func TestONNXPlatformRowRefusesWhatItCannotDo(t *testing.T) {
	s, _ := onnxStore(t, false)
	for op, want := range map[string]string{"install": "already installed", "check-dependencies": "has no check-dependencies"} {
		code, body := call(t, s.Handler(), "POST", Prefix+op, `{"package_name":"onnx"}`, "tok")
		if code != 400 || !strings.Contains(body, want) {
			t.Errorf("%s: %d %s", op, code, body)
		}
	}
	if !s.ONNXSupported() || !s.ONNXReady(context.Background()) {
		t.Error("supported/ready")
	}
}
