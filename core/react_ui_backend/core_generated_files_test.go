package react_ui_backend

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func generatedFilesFront(t *testing.T) (string, *fakeCore) {
	t.Helper()
	f := newFakeCore(t)
	f.config = `{"gradio_interface_options":{"server_name":"127.0.0.1","server_port":7770,"auth":["bob","pw"],"share":false,"inbrowser":true,"ssl_keyfile_password":"kp"},"proxy":{"allowed_hosts":["old.local"]}}`
	core := &Core{}
	core.Set(f.srv.URL, fakeToken)
	h, err := NewHandler(Config{Root: exportFixture(t), Port: testPort, Routes: routes(t, "core-generated-files"), Core: core})
	if err != nil {
		t.Fatal(err)
	}
	front := httptest.NewServer(h)
	t.Cleanup(front.Close)
	return front.URL, f
}

func TestGeneratedFilesView(t *testing.T) {
	front, _ := generatedFilesFront(t)
	r := request(t, "GET", front+"/api/go-data/generated-files", nil, nil)
	b := readAll(t, r)
	if r.StatusCode != 200 {
		t.Fatalf("%d %s", r.StatusCode, b)
	}
	// Only the file mode is here: the Gradio host's launch options are gone, and
	// secrets and who may reach the app (a Server settings matter) never appear.
	for _, gone := range []string{"show_api", "quiet", "max_threads", `"share"`, "gradio_prefix", "bob", `"pw"`, "kp", "auth", "allowed_hosts", `"lan"`, "env_locked"} {
		if strings.Contains(b, gone) {
			t.Errorf("view has %q: %s", gone, b)
		}
	}
	if !strings.Contains(b, `"file_mode_effective":"disk"`) {
		t.Errorf("no file mode in %s", b)
	}
}

func TestGeneratedFilesRefusesBadInput(t *testing.T) {
	front, f := generatedFilesFront(t)
	n := len(f.requests())
	for _, bad := range []string{
		`{"share":true}`, `{"max_threads":8}`, `{"nope":1}`, `[1]`, `{"lan":"yes"}`,
		`{"allowed_hosts":["a b"]}`, `{"allowed_hosts":["host:8080"]}`, `{"allowed_hosts":["a
b"]}`, `{"allowed_hosts":[""]}`,
	} {
		if r := request(t, "PUT", front+"/api/go-data/generated-files", strings.NewReader(bad), jsonHdr); r.StatusCode != 400 {
			t.Errorf("%s: %d", bad, r.StatusCode)
		}
	}
	for _, q := range f.requests()[n:] {
		if strings.HasPrefix(q, "POST") {
			t.Fatalf("a bad request wrote: %s", q)
		}
	}
}

// These settings must not be changed by a request that came over the network.
func TestGeneratedFilesWritesNeedALoopbackHost(t *testing.T) {
	f := newFakeCore(t)
	core := &Core{}
	core.Set(f.srv.URL, fakeToken)
	h := newGeneratedFiles(core, nil)

	req := httptest.NewRequest(http.MethodPut, "http://192.168.1.5:7770/api/go-data/generated-files", strings.NewReader(`{"file_mode":"router"}`))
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

func TestGeneratedFilesFileMode(t *testing.T) {
	front, f := generatedFilesFront(t)

	// Nothing stored: the default is in force.
	b := readAll(t, request(t, "GET", front+"/api/go-data/generated-files", nil, nil))
	for _, want := range []string{`"file_mode":""`, `"file_mode_effective":"disk"`, `"file_mode_locked":false`} {
		if !strings.Contains(b, want) {
			t.Errorf("missing %s in %s", want, b)
		}
	}

	r := request(t, "PUT", front+"/api/go-data/generated-files", strings.NewReader(`{"file_mode":"Router"}`), jsonHdr)
	b = readAll(t, r)
	if r.StatusCode != 200 || !strings.Contains(b, `"file_mode":"router"`) || !strings.Contains(b, `"file_mode_effective":"router"`) {
		t.Fatalf("put: %d %s", r.StatusCode, b)
	}
	got := f.requests()
	if last := got[len(got)-1]; !strings.Contains(last, `"namespace":"proxy"`) || !strings.Contains(last, `"file_mode":"router"`) || !strings.Contains(last, `"allowed_hosts":["old.local"]`) {
		t.Fatalf("write: %s", last)
	}

	// An empty value goes back to the default: the key is removed.
	r = request(t, "PUT", front+"/api/go-data/generated-files", strings.NewReader(`{"file_mode":""}`), jsonHdr)
	b = readAll(t, r)
	got = f.requests()
	if last := got[len(got)-1]; r.StatusCode != 200 || strings.Contains(last, "file_mode") || !strings.Contains(b, `"file_mode_effective":"disk"`) {
		t.Fatalf("reset: %d %s | %s", r.StatusCode, b, last)
	}

	if r := request(t, "PUT", front+"/api/go-data/generated-files", strings.NewReader(`{"file_mode":"warp"}`), jsonHdr); r.StatusCode != 400 {
		t.Errorf("an unknown mode: %d", r.StatusCode)
	}
}
