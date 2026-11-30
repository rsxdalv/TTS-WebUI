package react_ui_backend

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestExtensionListIsReadOnly(t *testing.T) {
	f := newFakeCore(t)
	core := &Core{}
	core.Set(f.srv.URL, fakeToken)
	h := newExtensionList(core)
	for kind, want := range map[string]int{"interface": 200, "decorator": 200, "install": 404, "..": 404, "": 404} {
		r := httptest.NewRequest("GET", "/x", nil)
		r.SetPathValue("kind", kind)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != want {
			t.Errorf("%q: %d", kind, w.Code)
		}
	}
	got := f.requests()
	// The map above is walked in random order, so only the set is checked.
	all := strings.Join(got, "\n")
	if len(got) != 2 || !strings.Contains(all, "GET /api/extcatalog/list?kind=interface") || !strings.Contains(all, "GET /api/extcatalog/list?kind=decorator") {
		t.Fatalf("forwarded: %v", got)
	}
}

func TestExtensionStateMergesResolveOfEveryClass(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get(coreTokenHeader) != fakeToken {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.RequestURI() {
		case "/api/extcatalog/list?kind=interface":
			_, _ = w.Write([]byte(`[{"extension_class":"text-to-speech"},{"extension_class":"tools"},{"extension_class":"text-to-speech"}]`))
		case "/api/extcatalog/resolve?kind=interface&extension_class=text-to-speech":
			_, _ = w.Write([]byte(`{"extensions":[{"package_name":"a.kokoro","enabled":true,"autostart":true,"installed":true,"proxy":"native"}]}`))
		case "/api/extcatalog/resolve?kind=interface&extension_class=tools":
			_, _ = w.Write([]byte(`{"extensions":[{"package_name":"b.tool","enabled":false,"installed":false}]}`))
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()
	core := &Core{}
	core.Set(srv.URL, fakeToken)

	r := httptest.NewRequest("GET", "/x", nil)
	r.SetPathValue("kind", "interface")
	w := httptest.NewRecorder()
	newExtensionState(core).ServeHTTP(w, r)
	if w.Code != 200 {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
	got := strings.TrimSpace(w.Body.String())
	want := `{"a.kokoro":{"installed":true,"enabled":true,"autostart":true,"proxy":"native"},"b.tool":{"installed":false,"enabled":false,"autostart":false}}`
	if got != want {
		t.Errorf("got  %s, want %s", got, want)
	}

	r = httptest.NewRequest("GET", "/x", nil)
	r.SetPathValue("kind", "bogus")
	w = httptest.NewRecorder()
	newExtensionState(core).ServeHTTP(w, r)
	if w.Code != 404 {
		t.Errorf("bogus kind: %d", w.Code)
	}
}

func TestExtensionCatalogIsRelayedFromTheCore(t *testing.T) {
	f := newFakeCore(t)
	core := &Core{}
	core.Set(f.srv.URL, fakeToken)
	r := httptest.NewRequest("GET", "/api/go-data/extensions/catalog", nil)
	w := httptest.NewRecorder()
	newExtensionCatalog(core).ServeHTTP(w, r)
	if w.Code != 200 {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
	if got := f.requests(); len(got) != 1 || !strings.HasPrefix(got[0], "GET /api/extcatalog/catalog") {
		t.Fatalf("forwarded: %v", got)
	}
	if w.Header().Get("Cache-Control") != "no-store" {
		t.Errorf("Cache-Control %q", w.Header().Get("Cache-Control"))
	}
}

// The catalog and its refresh are reached through the front port (the claim, not only the handlers): "catalog" is
// not taken for a kind of extension.
func TestExtensionCatalogThroughTheFrontPort(t *testing.T) {
	f := newFakeCore(t)
	core := &Core{}
	core.Set(f.srv.URL, fakeToken)
	h, err := NewHandler(Config{Root: exportFixture(t), Port: testPort, Routes: routes(t, "core-extensions"), Core: core})
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)
	if resp := request(t, "GET", srv.URL+"/api/go-data/extensions/catalog", nil, nil); resp.StatusCode != 200 {
		t.Fatalf("catalog: %d", resp.StatusCode)
	}
	if resp := request(t, "POST", srv.URL+"/api/go-data/extensions/catalog/refresh", nil, nil); resp.StatusCode != 200 {
		t.Fatalf("refresh: %d", resp.StatusCode)
	}
	seen := strings.Join(f.requests(), "\n")
	for _, want := range []string{"GET /api/extcatalog/catalog", "POST /api/extcatalog/refresh"} {
		if !strings.Contains(seen, want) {
			t.Errorf("the core did not get %q:\n%s", want, seen)
		}
	}
	if strings.Contains(seen, "extcatalog/list") {
		t.Errorf("the catalog was read as a kind of extension:\n%s", seen)
	}
}

func TestExtensionCatalogRefreshIsLocalOnly(t *testing.T) {
	var local, priv bool
	for _, c := range registeredClaims() {
		for _, p := range c.LocalOnly {
			local = local || p == "POST /api/go-data/extensions/catalog/refresh"
		}
		for _, p := range c.Privileged {
			priv = priv || strings.Contains(p, "extensions/catalog")
		}
	}
	if !local || priv {
		t.Errorf("refresh is local-only (the server asks GitHub), the read is not restricted: local=%v privileged=%v", local, priv)
	}
}
