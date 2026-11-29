package extprocs

import (
	"context"
	"strings"
	"testing"
)

// The default start of an engine: the process of its ui_stage, and the fall back from a shim that does not start.

func TestDefaultVariantFollowsTheStage(t *testing.T) {
	for stage, want := range map[string]string{
		"classic": "", "mirror": "", "": "", "turbo": "",
		"lite": VariantShim, "custom": VariantShim,
	} {
		if got := DefaultVariant(stage); got != want {
			t.Errorf("DefaultVariant(%q) = %q, want %q", stage, got, want)
		}
	}
	// "gradio" names the Gradio engine, so a route can tell it from "no variant"
	if v, err := NormalizeVariant("gradio"); err != nil || v != "" {
		t.Errorf("NormalizeVariant(gradio) = %q, %v", v, err)
	}
	if _, err := NormalizeVariant("Shim"); err == nil {
		t.Error("variant names are exact")
	}
}

func TestDefaultStartRunsOnlyTheProcessOfTheStage(t *testing.T) {
	for stage, want := range map[string]string{"classic": "", "mirror": "", "lite": VariantShim, "custom": VariantShim} {
		m, _, _ := newMgr(t, nil)
		res, err := m.StartDefault(context.Background(), "pkg", stage, StartRequest{})
		if err != nil || res.Variant != want {
			t.Fatalf("%s: %+v, %v", stage, res, err)
		}
		eventually(t, stage+" ready", func() bool { return variantState(m, "pkg", want) == StateReady })
		if len(m.List()) != 1 {
			t.Errorf("%s started more than one process: %+v", stage, m.List())
		}
		m.StopAll()
	}

	// an explicit "gradio" is the Gradio engine whatever the stage says
	m, _, _ := newMgr(t, nil)
	res, err := m.Start(context.Background(), "pkg", StartRequest{Variant: "gradio"})
	if err != nil || res.Variant != "" {
		t.Fatalf("explicit gradio: %+v, %v", res, err)
	}
	eventually(t, "gradio ready", func() bool { return variantState(m, "pkg", "") == StateReady })
	if again, _ := m.Start(context.Background(), "pkg", StartRequest{}); !again.AlreadyRunning {
		t.Error(`"gradio" and "" are two names of one process`)
	}
}

func TestShimThatFailsAsTheDefaultFallsBackToGradio(t *testing.T) {
	t.Setenv("FAKE_SHIM_FAIL", "ImportError: gradio shim has no 'Timer'")
	m, fr, _ := newMgr(t, nil)
	if _, err := m.StartDefault(context.Background(), "pkg", "lite", StartRequest{OpenAIProxyHost: "http://127.0.0.1:7778"}); err != nil {
		t.Fatal(err)
	}
	eventually(t, "gradio ready after the shim failed", func() bool { return variantState(m, "pkg", "") == StateReady })
	if got := variantState(m, "pkg", VariantShim); got != StateFailed {
		t.Errorf("shim state = %q", got)
	}
	if got := m.Fallback("pkg"); got != "ImportError: gradio shim has no 'Timer'" {
		t.Errorf("Fallback = %q, want the line that names the missing piece", got)
	}
	for _, st := range m.List() {
		if (st.Variant == "") != (st.Fallback != "") {
			t.Errorf("Fallback is for the Gradio engine only: %+v", st)
		}
	}
	if _, ok := fr.get("/pkg"); !ok {
		t.Error("the Gradio route is not there")
	}
	// the Gradio engine got the request's OpenAI host
	if g := variantReport(t, m, "pkg", ""); g.Env["OPENAI_PROXY_HOST"] != "http://127.0.0.1:7778" {
		t.Errorf("fallback start lost the OpenAI host: %+v", g.Env)
	}

	// while the reason is remembered, the default is Gradio and the shim is not tried again
	res, err := m.StartDefault(context.Background(), "pkg", "lite", StartRequest{})
	if err != nil || res.Variant != "" || !res.AlreadyRunning {
		t.Fatalf("second default start = %+v, %v", res, err)
	}
	if err := m.StopVariant("pkg", ""); err != nil {
		t.Fatal(err)
	}
	if got := m.Fallback("pkg"); got != "" {
		t.Errorf("a stop must clear the fallback, got %q", got)
	}
	for _, st := range m.List() {
		if st.Fallback != "" {
			t.Errorf("status still carries it: %+v", st)
		}
	}
	// ...so the next default start tries the shim again (and falls back again)
	if res, _ := m.StartDefault(context.Background(), "pkg", "lite", StartRequest{}); res.Variant != VariantShim {
		t.Fatalf("after the stop the default start = %+v", res)
	}
	eventually(t, "fell back again", func() bool { return variantState(m, "pkg", "") == StateReady && m.Fallback("pkg") != "" })
}

func TestFallbackReasonWithoutAShimMessageIsTheExit(t *testing.T) {
	t.Setenv("FAKE_SHIM_FAIL", "Traceback: boom")
	m, _, _ := newMgr(t, nil)
	if _, err := m.StartDefault(context.Background(), "pkg", "custom", StartRequest{}); err != nil {
		t.Fatal(err)
	}
	eventually(t, "fallback", func() bool { return m.Fallback("pkg") != "" })
	if got := m.Fallback("pkg"); !strings.Contains(got, "exited before ready") {
		t.Errorf("reason = %q", got)
	}
}

func TestOnlyADefaultStartFallsBack(t *testing.T) {
	t.Setenv("FAKE_SHIM_FAIL", "ImportError: gradio shim has no 'X'")
	m, _, _ := newMgr(t, nil)
	// the shim asked for by name (the Lite page's Start button) fails and stays failed
	if _, err := m.Start(context.Background(), "pkg", StartRequest{Variant: VariantShim}); err != nil {
		t.Fatal(err)
	}
	eventually(t, "shim failed", func() bool { return variantState(m, "pkg", VariantShim) == StateFailed })
	if got := variantState(m, "pkg", ""); got != "" || m.Fallback("pkg") != "" {
		t.Errorf("an explicit shim start started Gradio (%q) or set a fallback (%q)", got, m.Fallback("pkg"))
	}
}

func TestFallbackStartReplacesTheDeadShimInsideTheCap(t *testing.T) {
	t.Setenv("FAKE_SHIM_FAIL", "ImportError: gradio shim has no 'X'")
	m, fr, _ := newMgr(t, func(o *Options) { o.MaxRunning = 1 })
	if _, err := m.StartDefault(context.Background(), "pkg", "lite", StartRequest{}); err != nil {
		t.Fatal(err)
	}
	eventually(t, "gradio ready under a cap of 1", func() bool { return variantState(m, "pkg", "") == StateReady })
	if _, ok := fr.get("/pkg"); !ok {
		t.Error("the Gradio engine did not get its route")
	}
}
