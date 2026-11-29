package extprocs

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// The "shim" variant: the same package as a second process, without Gradio, at its own route.

func variantState(m *Manager, pkg, variant string) State {
	for _, s := range m.List() {
		if s.Package == pkg && s.Variant == variant {
			return s.State
		}
	}
	return ""
}

func variantReport(t *testing.T, m *Manager, pkg, variant string) report {
	t.Helper()
	var r report
	eventually(t, "report line from "+pkg+"~"+variant, func() bool {
		lines, err := m.LinesVariant(pkg, variant)
		if err != nil {
			t.Fatal(err)
		}
		for _, l := range lines {
			if strings.HasPrefix(l, "{") {
				return json.Unmarshal([]byte(l), &r) == nil
			}
		}
		return false
	})
	return r
}

func startBoth(t *testing.T, m *Manager, pkg string) (gradioPort, shimPort int) {
	t.Helper()
	gradioPort, shimPort = freeP(t), freeP(t)
	if _, err := m.Start(context.Background(), pkg, StartRequest{Port: gradioPort}); err != nil {
		t.Fatal(err)
	}
	if _, err := m.Start(context.Background(), pkg, StartRequest{Port: shimPort, Variant: VariantShim}); err != nil {
		t.Fatal(err)
	}
	eventually(t, "both ready", func() bool {
		return variantState(m, pkg, "") == StateReady && variantState(m, pkg, VariantShim) == StateReady
	})
	return gradioPort, shimPort
}

func TestShimRunsBesideTheGradioEngineWithItsOwnRouteAndEnvironment(t *testing.T) {
	m, fr, root := newMgr(t, func(o *Options) {
		o.PackageEnv = func(string) ([]string, error) { return []string{"PYTHONPATH=/entry/path"}, nil }
	})
	defer m.StopAll()
	gp, sp := startBoth(t, m, "pkg")

	if got, _ := fr.get("/pkg"); got != fmt.Sprintf("http://127.0.0.1:%d", gp) {
		t.Errorf("Gradio route = %q", got)
	}
	if got, _ := fr.get("/zero-gradio/shim/pkg"); got != fmt.Sprintf("http://127.0.0.1:%d", sp) {
		t.Errorf("shim route = %q", got)
	}
	list := m.List()
	if len(list) != 2 || list[0].Variant != "" || list[1].Variant != VariantShim || list[0].Package != "pkg" || list[1].Package != "pkg" {
		t.Fatalf("list = %+v", list)
	}

	g := variantReport(t, m, "pkg", "")
	if got := g.Args[len(g.Args)-1]; got != "tts_webui.extensions_loader.proxy_harness" {
		t.Errorf("Gradio engine runs %q", got)
	}
	if g.Env["GRADIO_ROOT_PATH"] != "/pkg" || strings.Contains(g.Env["PYTHONPATH"], "zero_gradio") || g.Env["TTS_WEBUI_UI_VARIANT"] != "" {
		t.Errorf("Gradio engine env = %+v", g.Env)
	}

	s := variantReport(t, m, "pkg", VariantShim)
	if got := s.Args[len(s.Args)-1]; got != "tts_webui.zero_gradio.shim_harness" {
		t.Errorf("shim runs %q", got)
	}
	if s.Pid == g.Pid {
		t.Error("the shim is not a process of its own")
	}
	if _, has := s.Env["GRADIO_ROOT_PATH"]; has {
		t.Errorf("shim got a Gradio root path: %q", s.Env["GRADIO_ROOT_PATH"])
	}
	want := filepath.Join(root.Dir(), "tts_webui", "zero_gradio", "shim") + string(os.PathListSeparator) + "/entry/path"
	if s.Env["PYTHONPATH"] != want {
		t.Errorf("PYTHONPATH = %q, want the shim folder first, then the old path: %q", s.Env["PYTHONPATH"], want)
	}
	if s.Env["TTS_WEBUI_UI_VARIANT"] != VariantShim || s.Env["GRADIO_SERVER_PORT"] != fmt.Sprint(sp) {
		t.Errorf("shim env = %+v", s.Env)
	}
}

func TestStoppingOneVariantLeavesTheOther(t *testing.T) {
	m, fr, _ := newMgr(t, nil)
	defer m.StopAll()
	startBoth(t, m, "pkg")

	if err := m.StopVariant("pkg", VariantShim); err != nil {
		t.Fatal(err)
	}
	if variantState(m, "pkg", VariantShim) != StateExited || variantState(m, "pkg", "") != StateReady {
		t.Fatalf("after stopping the shim: gradio=%q shim=%q", variantState(m, "pkg", ""), variantState(m, "pkg", VariantShim))
	}
	if _, ok := fr.get("/zero-gradio/shim/pkg"); ok {
		t.Error("the shim route is still there")
	}
	if _, ok := fr.get("/pkg"); !ok {
		t.Error("the Gradio route went with it")
	}

	if _, err := m.Start(context.Background(), "pkg", StartRequest{Port: freeP(t), Variant: VariantShim}); err != nil {
		t.Fatal(err)
	}
	eventually(t, "shim ready again", func() bool { return variantState(m, "pkg", VariantShim) == StateReady })
	if err := m.Stop("pkg"); err != nil {
		t.Fatal(err)
	}
	if variantState(m, "pkg", "") != StateExited || variantState(m, "pkg", VariantShim) != StateReady {
		t.Fatalf("Stop must mean the Gradio engine: gradio=%q shim=%q", variantState(m, "pkg", ""), variantState(m, "pkg", VariantShim))
	}
}

func TestStopIfRunningStopsEveryVariant(t *testing.T) {
	m, fr, _ := newMgr(t, nil)
	defer m.StopAll()
	startBoth(t, m, "pkg")
	if !m.StopIfRunning("pkg") {
		t.Fatal("nothing stopped")
	}
	// removing the venv (uninstall) needs both processes gone
	if variantState(m, "pkg", "") != StateExited || variantState(m, "pkg", VariantShim) != StateExited {
		t.Fatalf("gradio=%q shim=%q", variantState(m, "pkg", ""), variantState(m, "pkg", VariantShim))
	}
	if _, ok := fr.get("/zero-gradio/shim/pkg"); ok {
		t.Error("shim route left")
	}
	if m.StopIfRunning("pkg") {
		t.Error("reported a stop for engines that had exited")
	}
}

func TestStartingTheSameVariantTwiceFindsTheRunningOne(t *testing.T) {
	m, _, _ := newMgr(t, nil)
	defer m.StopAll()
	first, err := m.Start(context.Background(), "pkg", StartRequest{Port: freeP(t), Variant: VariantShim})
	if err != nil {
		t.Fatal(err)
	}
	again, err := m.Start(context.Background(), "pkg", StartRequest{Variant: VariantShim})
	if err != nil || !again.AlreadyRunning || again.Pid != first.Pid {
		t.Fatalf("second start = %+v, %v", again, err)
	}
	if len(m.List()) != 1 {
		t.Fatalf("list = %+v", m.List())
	}
}

func TestRequestsToTheShimRouteKeepItBusyAndCountForTheCap(t *testing.T) {
	m, _, _ := newMgr(t, func(o *Options) { o.IdleTimeout = time.Hour })
	defer m.StopAll()
	startBoth(t, m, "pkg")

	done := m.Activity("/zero-gradio/shim/pkg") // the shim is generating
	later := time.Now().Add(2 * time.Hour)
	got := m.reapIdle(later)
	if len(got) != 1 || got[0] != "pkg" {
		t.Fatalf("reaped %v, want only the idle Gradio engine", got)
	}
	if variantState(m, "pkg", VariantShim) != StateReady {
		t.Fatal("the busy shim was stopped")
	}
	done()
	if got := m.reapIdle(later.Add(2 * time.Hour)); len(got) != 1 || got[0] != "pkg~shim" {
		t.Fatalf("reaped %v after the request ended", got)
	}

	m2, fr2, _ := newMgr(t, func(o *Options) { o.MaxRunning = 1 })
	defer m2.StopAll()
	startReady(t, m2, fr2, "pkg")
	if _, err := m2.Start(context.Background(), "pkg", StartRequest{Variant: VariantShim}); err != nil {
		t.Fatalf("cap: %v", err)
	}
	eventually(t, "shim ready", func() bool { return variantState(m2, "pkg", VariantShim) == StateReady })
	if _, ok := fr2.get("/pkg"); ok {
		t.Error("the cap of 1 did not stop the Gradio engine when the shim started")
	}
}

func TestVariantIsValidated(t *testing.T) {
	m, _, _ := newMgr(t, nil)
	if err := ValidateVariant("nope"); !errors.Is(err, ErrInvalidVariant) {
		t.Errorf("ValidateVariant(nope) = %v", err)
	}
	if err := ValidateVariant("gradio"); err != nil {
		t.Errorf("ValidateVariant(gradio) = %v: it is the explicit name of the Gradio engine", err)
	}
	if _, err := m.Start(context.Background(), "pkg", StartRequest{Variant: "x"}); !errors.Is(err, ErrInvalidVariant) {
		t.Errorf("Start with a bad variant = %v", err)
	}
	if len(m.List()) != 0 {
		t.Errorf("a refused start left an entry: %+v", m.List())
	}
	if err := m.StopVariant("pkg", "x"); !errors.Is(err, ErrInvalidVariant) {
		t.Errorf("StopVariant with a bad variant = %v", err)
	}
	if err := m.StopVariant("pkg", VariantShim); !errors.Is(err, ErrNotFound) {
		t.Errorf("StopVariant of one that never ran = %v", err)
	}
}

func TestAPITakesTheVariant(t *testing.T) {
	m, fr, _ := newMgr(t, nil)
	defer m.StopAll()
	h := m.Handler()
	j := "application/json"

	if c := do(t, h, "POST", "/api/extensions/pkg/start", j, "tok", `{"variant":"nope"}`).Code; c != 400 {
		t.Errorf("start with a bad variant = %d", c)
	}
	if c := do(t, h, "POST", "/api/extensions/pkg/start", j, "tok", fmt.Sprintf(`{"variant":"shim","port":%d}`, freeP(t))).Code; c != 200 {
		t.Fatalf("start shim = %d", c)
	}
	eventually(t, "shim route", func() bool { _, ok := fr.get("/zero-gradio/shim/pkg"); return ok })
	if c := do(t, h, "GET", "/api/extensions/pkg/logs?variant=shim", "", "tok", "").Code; c != 200 {
		t.Errorf("shim logs = %d", c)
	}
	if c := do(t, h, "GET", "/api/extensions/pkg/logs", "", "tok", "").Code; c != 404 {
		t.Errorf("Gradio logs of an engine that never ran = %d, want 404", c)
	}
	if c := do(t, h, "POST", "/api/extensions/pkg/stop?variant=nope", j, "tok", "{}").Code; c != 400 {
		t.Errorf("stop with a bad variant = %d", c)
	}
	if c := do(t, h, "POST", "/api/extensions/pkg/stop", j, "tok", "{}").Code; c != 404 {
		t.Errorf("stopping the Gradio engine must not stop the shim: %d", c)
	}
	if c := do(t, h, "POST", "/api/extensions/pkg/stop?variant=shim", j, "tok", "{}").Code; c != 200 {
		t.Errorf("stop shim = %d", c)
	}
	if _, ok := fr.get("/zero-gradio/shim/pkg"); ok {
		t.Error("route left after the stop")
	}
}
