package launcher

import (
	"context"
	"errors"
	"reflect"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/extcatalog"
	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/extprocs"
)

type fakeAutostartCat struct {
	classes map[string][]extcatalog.Loadable
	order   []string
	failOn  string
}

func (c fakeAutostartCat) Interface() []*extcatalog.Obj {
	var out []*extcatalog.Obj
	for _, cl := range c.order {
		out = append(out, &extcatalog.Obj{Keys: []string{"extension_class"}, Vals: map[string]any{"extension_class": cl}})
	}
	return out
}

func (c fakeAutostartCat) Resolve(kind, class string) (extcatalog.Resolved, error) {
	if class == c.failOn {
		return extcatalog.Resolved{}, errors.New("boom")
	}
	return extcatalog.Resolved{Extensions: c.classes[class]}, nil
}

func (fakeAutostartCat) UIStage(pkg string) string { return "stage-" + pkg }

type fakeStarter struct {
	calls []string
	hosts []string
	stage []string
	fail  string
}

func (f *fakeStarter) StartDefault(_ context.Context, pkg, stage string, req extprocs.StartRequest) (extprocs.StartResult, error) {
	if pkg == f.fail {
		return extprocs.StartResult{}, errors.New("no python")
	}
	f.calls = append(f.calls, pkg)
	f.hosts = append(f.hosts, req.OpenAIProxyHost)
	f.stage = append(f.stage, stage)
	return extprocs.StartResult{}, nil
}

func ld(pkg string, proxy string, enabled, installed, autostart bool) extcatalog.Loadable {
	return extcatalog.Loadable{PackageName: pkg, Name: pkg, Proxy: proxy, Enabled: enabled, Installed: installed, Autostart: autostart}
}

func TestAutostartStartsOnlyEnabledInstalledOwnVenvEnginesSetToAutostart(t *testing.T) {
	cat := fakeAutostartCat{
		order: []string{"text-to-speech", "tools"},
		classes: map[string][]extcatalog.Loadable{
			"text-to-speech": {
				ld("on", "native", true, true, true),
				ld("off", "native", false, true, true),
				ld("missing", "native", true, false, true),
				ld("manual", "native", true, true, false),
				ld("inhost", "", true, true, true),
			},
			"tools": {ld("tool", "native", true, true, true)},
		},
	}
	var st fakeStarter
	got := autostartEngines(context.Background(), cat, &st, "http://127.0.0.1:7778", func(string, ...any) {})
	if want := []string{"on", "tool"}; !reflect.DeepEqual(got, want) || !reflect.DeepEqual(st.calls, want) {
		t.Fatalf("started %v, calls %v, want %v", got, st.calls, want)
	}
	if !reflect.DeepEqual(st.hosts, []string{"http://127.0.0.1:7778", "http://127.0.0.1:7778"}) {
		t.Errorf("proxy host: %v", st.hosts)
	}
	if st.stage[0] != "stage-on" {
		t.Errorf("the engine's default (its ui_stage) is started: %v", st.stage)
	}
}

func TestAutostartSurvivesFailures(t *testing.T) {
	cat := fakeAutostartCat{
		order:  []string{"a", "bad", "b"},
		failOn: "bad",
		classes: map[string][]extcatalog.Loadable{
			"a": {ld("broken", "native", true, true, true), ld("fine", "native", true, true, true)},
			"b": {ld("last", "native", true, true, true)},
		},
	}
	st := fakeStarter{fail: "broken"}
	var logged []string
	got := autostartEngines(context.Background(), cat, &st, "", func(f string, a ...any) { logged = append(logged, f) })
	if want := []string{"fine", "last"}; !reflect.DeepEqual(got, want) {
		t.Fatalf("started %v, want %v", got, want)
	}
	if len(logged) < 3 {
		t.Errorf("a failed list and a failed start are logged: %v", logged)
	}
}

func TestAutostartStopsWhenTheAppStops(t *testing.T) {
	cat := fakeAutostartCat{order: []string{"a"}, classes: map[string][]extcatalog.Loadable{"a": {ld("x", "native", true, true, true)}}}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	var st fakeStarter
	if got := autostartEngines(ctx, cat, &st, "", func(string, ...any) {}); len(got) != 0 || len(st.calls) != 0 {
		t.Fatalf("started after the app stopped: %v", got)
	}
}
