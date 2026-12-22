package react_ui_backend

import (
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
)

// The normal port, with privileged actions blocked, still reads the list for this computer; a LAN client does not,
// and there is no way to write through it.
func TestExtListIsReadableOnTheNormalPortFromThisComputer(t *testing.T) {
	ctl := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get(coreTokenHeader) != fakeToken || r.Method != http.MethodGet || r.URL.Path != "/api/ext-list" {
			w.WriteHeader(http.StatusTeapot)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, `{"extensions":[]}`)
	}))
	t.Cleanup(ctl.Close)
	core := &Core{}
	core.Set(ctl.URL, fakeToken)
	h, err := NewHandler(Config{Root: exportFixture(t), Port: testPort, Routes: routes(t, "core-ext-list"), Core: core,
		Privileged: PrivilegedBlocked, ControlPort: 7999})
	if err != nil {
		t.Fatal(err)
	}
	if rec := callAs(t, h, extListRoute, here); rec.Code != 200 || rec.Body.String() != `{"extensions":[]}` {
		t.Fatalf("from this computer: %d %s", rec.Code, rec.Body.String())
	}
	if rec := callAs(t, h, extListRoute, lan); !refusedWith(rec, localText) {
		t.Fatalf("from the network: %d %s", rec.Code, rec.Body.String())
	}
	if rec := callAs(t, h, "POST /api/go-data/ext/list", here); rec.Code < 400 {
		t.Fatalf("a POST was answered: %d %s", rec.Code, rec.Body.String())
	}
}
