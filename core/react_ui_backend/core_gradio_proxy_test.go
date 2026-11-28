package react_ui_backend

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func gradioProxyFront(t *testing.T) (string, *fakeCore) {
	t.Helper()
	f := newFakeCore(t)
	f.config = `{"gradio_interface_options":{"server_name":"127.0.0.1","server_port":7770,"auth":["bob","pw"],"share":false,"inbrowser":true,"ssl_keyfile_password":"kp"},"proxy":{"lan":false}}`
	core := &Core{}
	core.Set(f.srv.URL, fakeToken)
	h, err := NewHandler(Config{Root: exportFixture(t), Port: testPort, Routes: routes(t, "core-gradio-proxy"), Core: core})
	if err != nil {
		t.Fatal(err)
	}
	front := httptest.NewServer(h)
	t.Cleanup(front.Close)
	return front.URL, f
}

func TestGradioProxyView(t *testing.T) {
	front, _ := gradioProxyFront(t)
	r := request(t, "GET", front+"/api/go-data/gradio-proxy", nil, nil)
	b := readAll(t, r)
	if r.StatusCode != 200 {
		t.Fatalf("%d %s", r.StatusCode, b)
	}
	// Defaults come from Gradio's own, secrets never appear.
	for _, want := range []string{`"lan":false`, `"allowed_hosts":[]`, `"show_api":true`, `"quiet":true`, `"max_threads":40`, `"share":false`} {
		if !strings.Contains(b, want) {
			t.Errorf("missing %s in %s", want, b)
		}
	}
	for _, secret := range []string{"bob", `"pw"`, "kp", "auth"} {
		if strings.Contains(b, secret) {
			t.Errorf("view leaks %q: %s", secret, b)
		}
	}
}

func TestGradioProxyPutWritesOnlyWhatChanged(t *testing.T) {
	front, f := gradioProxyFront(t)

	// Network only: the proxy section is written, gradio_interface_options is not.
	r := request(t, "PUT", front+"/api/go-data/gradio-proxy", strings.NewReader(`{"lan":true,"allowed_hosts":["My-PC.local"," 192.168.1.5 ","my-pc.local"]}`), jsonHdr)
	if r.StatusCode != 200 {
		t.Fatalf("put: %d %s", r.StatusCode, readAll(t, r))
	}
	writes := 0
	var last string
	for _, q := range f.requests() {
		if strings.HasPrefix(q, "POST /api/config/replace-section") {
			writes++
			last = q
		}
	}
	if writes != 1 || !strings.Contains(last, `"namespace":"proxy"`) || !strings.Contains(last, `"lan":true`) || !strings.Contains(last, `"allowed_hosts":["my-pc.local","192.168.1.5"]`) {
		t.Fatalf("writes=%d last=%s", writes, last)
	}

	// Gradio options: merged into the section, the rest (auth, secrets) stays.
	r = request(t, "PUT", front+"/api/go-data/gradio-proxy", strings.NewReader(`{"show_api":false,"max_threads":8}`), jsonHdr)
	if r.StatusCode != 200 {
		t.Fatalf("put: %d %s", r.StatusCode, readAll(t, r))
	}
	got := f.requests()
	last = got[len(got)-1]
	for _, want := range []string{`"namespace":"gradio_interface_options"`, `"show_api":false`, `"max_threads":8`, `"auth":["bob","pw"]`, `"ssl_keyfile_password":"kp"`, `"inbrowser":true`} {
		if !strings.Contains(last, want) {
			t.Errorf("missing %s in %s", want, last)
		}
	}
}

func TestGradioProxyRefusesBadInput(t *testing.T) {
	front, f := gradioProxyFront(t)
	n := len(f.requests())
	for _, bad := range []string{
		`{"max_threads":0}`, `{"max_threads":5000}`, `{"nope":1}`, `[1]`, `{"lan":"yes"}`,
		`{"allowed_hosts":["a b"]}`, `{"allowed_hosts":["host:8080"]}`, `{"allowed_hosts":["a\nb"]}`, `{"allowed_hosts":[""]}`,
	} {
		if r := request(t, "PUT", front+"/api/go-data/gradio-proxy", strings.NewReader(bad), jsonHdr); r.StatusCode != 400 {
			t.Errorf("%s: %d", bad, r.StatusCode)
		}
	}
	for _, q := range f.requests()[n:] {
		if strings.HasPrefix(q, "POST") {
			t.Fatalf("a bad request wrote: %s", q)
		}
	}
}

// The network switch must not be flipped by a request that came over the network.
func TestGradioProxyWritesNeedALoopbackHost(t *testing.T) {
	f := newFakeCore(t)
	core := &Core{}
	core.Set(f.srv.URL, fakeToken)
	h := newGradioProxy(core, "/gradio-legacy", nil)

	req := httptest.NewRequest(http.MethodPut, "http://192.168.1.5:7770/api/go-data/gradio-proxy", strings.NewReader(`{"lan":true}`))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("over the network: %d %s", rec.Code, rec.Body.String())
	}
	for _, q := range f.requests() {
		if strings.HasPrefix(q, "POST") {
			t.Fatalf("a refused request wrote: %s", q)
		}
	}
}

func TestGradioProxyFileMode(t *testing.T) {
	front, f := gradioProxyFront(t)

	// Nothing stored: the default is in force.
	b := readAll(t, request(t, "GET", front+"/api/go-data/gradio-proxy", nil, nil))
	for _, want := range []string{`"file_mode":""`, `"file_mode_effective":"disk"`, `"file_mode_locked":false`} {
		if !strings.Contains(b, want) {
			t.Errorf("missing %s in %s", want, b)
		}
	}

	r := request(t, "PUT", front+"/api/go-data/gradio-proxy", strings.NewReader(`{"file_mode":"Router"}`), jsonHdr)
	b = readAll(t, r)
	if r.StatusCode != 200 || !strings.Contains(b, `"file_mode":"router"`) || !strings.Contains(b, `"file_mode_effective":"router"`) {
		t.Fatalf("put: %d %s", r.StatusCode, b)
	}
	got := f.requests()
	if last := got[len(got)-1]; !strings.Contains(last, `"namespace":"proxy"`) || !strings.Contains(last, `"file_mode":"router"`) || !strings.Contains(last, `"lan":false`) {
		t.Fatalf("write: %s", last)
	}

	// An empty value goes back to the default: the key is removed.
	r = request(t, "PUT", front+"/api/go-data/gradio-proxy", strings.NewReader(`{"file_mode":""}`), jsonHdr)
	b = readAll(t, r)
	got = f.requests()
	if last := got[len(got)-1]; r.StatusCode != 200 || strings.Contains(last, "file_mode") || !strings.Contains(b, `"file_mode_effective":"disk"`) {
		t.Fatalf("reset: %d %s | %s", r.StatusCode, b, last)
	}

	if r := request(t, "PUT", front+"/api/go-data/gradio-proxy", strings.NewReader(`{"file_mode":"warp"}`), jsonHdr); r.StatusCode != 400 {
		t.Errorf("an unknown mode: %d", r.StatusCode)
	}
}
