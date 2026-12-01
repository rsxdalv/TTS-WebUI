package react_ui_backend

import (
	"net/http/httptest"
	"strings"
	"testing"
)

func TestNoticesStoreAndValidate(t *testing.T) {
	f := newFakeCore(t)
	f.config = `{"notices":{"setup.network":{"state":"done","at":"2026-12-01T10:00:00Z"},"odd":{"state":"later"}}}`
	core := &Core{}
	core.Set(f.srv.URL, fakeToken)
	h, err := NewHandler(Config{Root: exportFixture(t), Port: testPort, Routes: routes(t, "core-notices"), Core: core})
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)
	front := srv.URL

	// Only the two stored states are listed.
	body := readAll(t, request(t, "GET", front+"/api/go-data/notices", nil, nil))
	if !strings.Contains(body, `"setup.network"`) || strings.Contains(body, `"odd"`) {
		t.Fatalf("GET: %s", body)
	}

	put := func(path, payload string) (int, string) {
		resp := request(t, "PUT", front+path, strings.NewReader(payload), jsonHdr)
		return resp.StatusCode, readAll(t, resp)
	}
	if code, body := put("/api/go-data/notices/changelog.1", `{"state":"dismissed"}`); code != 200 || !strings.Contains(body, `"changelog.1"`) {
		t.Fatalf("PUT: %d %s", code, body)
	}
	var replaced bool
	for _, r := range f.requests() {
		if strings.HasPrefix(r, "POST /api/config/replace-section") && strings.Contains(r, `"namespace":"notices"`) &&
			strings.Contains(r, `"changelog.1"`) && strings.Contains(r, `"setup.network"`) {
			replaced = true
		}
	}
	if !replaced {
		t.Fatalf("the section was not replaced with both notices: %v", f.requests())
	}

	for _, c := range []struct{ path, payload string }{
		{"/api/go-data/notices/changelog.1", `{"state":"later"}`},
		{"/api/go-data/notices/changelog.1", `{"state":"done","x":1}`},
		{"/api/go-data/notices/Bad_ID", `{"state":"done"}`},
		{"/api/go-data/notices/changelog.1", `[]`},
	} {
		if code, _ := put(c.path, c.payload); code != 400 {
			t.Errorf("%s %s: %d", c.path, c.payload, code)
		}
	}
}
