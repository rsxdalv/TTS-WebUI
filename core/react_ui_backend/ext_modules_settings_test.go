package react_ui_backend

import (
	"strings"
	"testing"
)

// block_add_ons_on_control is on unless config.json says otherwise, shows in the
// view, and a PUT writes it into the proxy section with the section's other keys kept.
func TestServerSettingsBlockAddOnsOnControl(t *testing.T) {
	f := newFakeCore(t)
	f.config = `{"gradio_interface_options":{"server_name":"0.0.0.0","server_port":7770},"proxy":{"file_mode":"router"}}`
	core := &Core{}
	core.Set(f.srv.URL, fakeToken)
	front := coreFront(t, core)

	if b := readAll(t, request(t, "GET", front+"/api/go-data/server-settings", nil, nil)); !strings.Contains(b, `"block_add_ons_on_control":true`) {
		t.Fatalf("the default should be on: %s", b)
	}

	r := request(t, "PUT", front+"/api/go-data/server-settings", strings.NewReader(`{"block_add_ons_on_control":false}`), jsonHdr)
	if r.StatusCode != 200 {
		t.Fatalf("put: %d %s", r.StatusCode, readAll(t, r))
	}
	var proxyWrite string
	for _, q := range f.requests() {
		if strings.HasPrefix(q, "POST /api/config/replace-section") && strings.Contains(q, `"namespace":"proxy"`) {
			proxyWrite = q
		}
	}
	if proxyWrite == "" {
		t.Fatal("the proxy section was not written")
	}
	for _, want := range []string{`"block_add_ons_on_control":false`, `"file_mode":"router"`} {
		if !strings.Contains(proxyWrite, want) {
			t.Errorf("missing %s in %s", want, proxyWrite)
		}
	}

	f2 := newFakeCore(t)
	f2.config = `{"proxy":{"block_add_ons_on_control":false}}`
	core2 := &Core{}
	core2.Set(f2.srv.URL, fakeToken)
	if b := readAll(t, request(t, "GET", coreFront(t, core2)+"/api/go-data/server-settings", nil, nil)); !strings.Contains(b, `"block_add_ons_on_control":false`) {
		t.Fatalf("a saved false should show: %s", b)
	}
}
