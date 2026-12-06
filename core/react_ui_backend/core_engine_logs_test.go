package react_ui_backend

import (
	"net/http/httptest"
	"strings"
	"testing"
)

func TestEngineLogsForwardOnlyTheTailAndTheVariant(t *testing.T) {
	f := newFakeCore(t)
	core := &Core{}
	core.Set(f.srv.URL, fakeToken)
	h, err := NewHandler(Config{Root: exportFixture(t), Port: testPort, Routes: routes(t, "core-engine-logs"), Core: core})
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)
	const pkg = "tts_webui_extension.bark"
	base := srv.URL + "/api/go-data/engines/" + pkg + "/logs"

	for _, c := range []struct{ query, want string }{
		{"", "GET /api/extensions/" + pkg + "/logs?tail=300 "},
		{"?tail=50", "GET /api/extensions/" + pkg + "/logs?tail=50 "},
		{"?tail=99999", "GET /api/extensions/" + pkg + "/logs?tail=2000 "},
		{"?tail=0&variant=shim", "GET /api/extensions/" + pkg + "/logs?tail=0&variant=shim "},
	} {
		if r := request(t, "GET", base+c.query, nil, nil); r.StatusCode != 200 {
			t.Fatalf("%q: %d", c.query, r.StatusCode)
		}
		got := f.requests()
		if last := got[len(got)-1]; !strings.HasPrefix(last, c.want) {
			t.Errorf("%q forwarded %q, want %q", c.query, last, c.want)
		}
	}
	// a bad name, line count or variant does not reach the core (each would end up in a URL there)
	n := len(f.requests())
	for _, u := range []string{
		srv.URL + "/api/go-data/engines/a..b/logs",
		base + "?tail=x",
		base + "?tail=-1",
		base + "?variant=nope",
		base + "?variant=shim%26x=1",
	} {
		if r := request(t, "GET", u, nil, nil); r.StatusCode != 400 {
			t.Errorf("%s: %d, want 400", u, r.StatusCode)
		}
	}
	if got := f.requests(); len(got) != n {
		t.Fatalf("a refused request reached the core: %v", got[n:])
	}
}
