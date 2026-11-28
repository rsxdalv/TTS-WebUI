package openaiapi

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

// engine is a fake engine process serving the harness's routes.
type engine struct {
	srv  *httptest.Server
	mu   sync.Mutex
	auth []string // the Authorization header of each request it got
	hold chan struct{}
}

func newEngine(t *testing.T, key string, hold chan struct{}) *engine {
	t.Helper()
	e := &engine{hold: hold}
	e.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		e.mu.Lock()
		e.auth = append(e.auth, r.Header.Get("Authorization"))
		e.mu.Unlock()
		if key != "" && r.Header.Get("Authorization") != "Bearer "+key {
			w.WriteHeader(401)
			return
		}
		switch r.URL.Path {
		case "/v1/audio/speech":
			w.Header().Set("Content-Type", "audio/wav")
			_, _ = io.WriteString(w, "RIFF")
			w.(http.Flusher).Flush()
			if e.hold != nil {
				<-e.hold
			}
			_, _ = io.WriteString(w, "-engine")
		case "/v1/audio/voices/mms":
			_, _ = io.WriteString(w, `{"voices":[{"value":"eng","label":"Eng"}]}`)
		default:
			w.WriteHeader(404)
		}
	}))
	t.Cleanup(e.srv.Close)
	return e
}

func (e *engine) seenAuth() []string {
	e.mu.Lock()
	defer e.mu.Unlock()
	return append([]string(nil), e.auth...)
}

func do(t *testing.T, method, url, body string, hdr map[string]string) (int, string) {
	t.Helper()
	req, _ := http.NewRequest(method, url, strings.NewReader(body))
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	for k, v := range hdr {
		req.Header.Set(k, v)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(resp.Body)
	return resp.StatusCode, string(b)
}

// fakeEngines is the app's side: which package serves a model, and starting it.
type fakeEngines struct {
	pkgs   map[string]string // model -> package
	models []string
	ensure func(ctx context.Context, pkg, proxyHost string) error
	calls  atomic.Int32
}

func (f *fakeEngines) PackageFor(m string) string { return f.pkgs[m] }
func (f *fakeEngines) Models() []string           { return f.models }
func (f *fakeEngines) Ensure(ctx context.Context, pkg, host string) error {
	f.calls.Add(1)
	if f.ensure != nil {
		return f.ensure(ctx, pkg, host)
	}
	return nil
}

func startWith(t *testing.T, c *cfg, legacyAddr string, eng Engines, wait time.Duration) (*Server, string) {
	t.Helper()
	s := New(Options{Config: c, LegacyAddr: legacyAddr, Engines: eng, RegisterWait: wait, Lookup: func(string) string { return "" }})
	st, err := s.Start()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { s.Stop() })
	return s, "http://" + st.Bound
}

func register(t *testing.T, base, model, url, key string) {
	t.Helper()
	body := `{"model":"` + model + `","url":"` + url + `"`
	if key != "" {
		body += `,"api_key":"` + key + `"`
	}
	if code, b := do(t, "POST", base+RegisterPath, body+`}`, nil); code != 201 {
		t.Fatalf("register: %d %s", code, b)
	}
}

func TestRegisterRoutesKeepTheHarnessShapes(t *testing.T) {
	c := &cfg{doc: section("127.0.0.1", freePort(t), "")}
	_, base := startWith(t, c, "", nil, 0)
	eng := newEngine(t, "", nil)
	code, body := do(t, "POST", base+RegisterPath, `{"model":"mms","url":"`+eng.srv.URL+`/","api_key":"k"}`, nil)
	if code != 201 || !strings.Contains(body, `"registered":"mms"`) || !strings.Contains(body, `"url":"`+eng.srv.URL+`"`) {
		t.Errorf("register: %d %s", code, body)
	}
	code, body = do(t, "GET", base+RegisterPath, "", nil)
	if code != 200 || !strings.Contains(body, `"has_api_key":true`) || strings.Contains(body, `"api_key"`) || !strings.Contains(body, `"model":"mms"`) {
		t.Errorf("list must not show the key: %d %s", code, body)
	}
	if code, body = do(t, "DELETE", base+RegisterPath+"/mms", "", nil); code != 200 || !strings.Contains(body, `"unregistered":"mms"`) {
		t.Errorf("unregister: %d %s", code, body)
	}
	if code, body = do(t, "DELETE", base+RegisterPath+"/mms", "", nil); code != 404 || !strings.Contains(body, "No proxy registered for model 'mms'") {
		t.Errorf("unregister twice: %d %s", code, body)
	}
	for _, bad := range []string{`{"model":"m","url":"ftp://x"}`, `{"model":"","url":"http://x"}`, `{"model":"m","url":"nonsense"}`, `not json`} {
		if code, _ := do(t, "POST", base+RegisterPath, bad, nil); code != 422 {
			t.Errorf("%s: %d", bad, code)
		}
	}
}

func TestRegisteringNeedsTheKeyUnlessItComesFromThisMachine(t *testing.T) {
	c := &cfg{doc: section("127.0.0.1", freePort(t), "sk-secret")}
	_, base := startWith(t, c, "", nil, 0)
	body := `{"model":"m","url":"http://127.0.0.1:9"}`
	if code, _ := do(t, "POST", base+RegisterPath, body, nil); code != 201 {
		t.Errorf("an engine on this machine sends no key: %d", code)
	}
	fwd := map[string]string{"X-Forwarded-For": "203.0.113.5"}
	if code, _ := do(t, "POST", base+RegisterPath, body, fwd); code != 401 {
		t.Errorf("a request that came through a proxy needs the key: %d", code)
	}
	fwd["Authorization"] = "Bearer sk-secret"
	if code, _ := do(t, "POST", base+RegisterPath, body, fwd); code != 201 {
		t.Errorf("with the key: %d", code)
	}
	if code, _ := do(t, "GET", base+RegisterPath, "", map[string]string{"X-Forwarded-For": "203.0.113.5"}); code != 401 {
		t.Errorf("listing needs the key from elsewhere: %d", code)
	}
}

func TestARegisteredModelGoesToItsEngineWithTheEnginesKeyAndStreams(t *testing.T) {
	hold := make(chan struct{})
	eng := newEngine(t, "eng-key", hold)
	c := &cfg{doc: section("127.0.0.1", freePort(t), "client-key")}
	_, base := startWith(t, c, "", nil, 0)
	register(t, base, "mms", eng.srv.URL, "eng-key")

	req, _ := http.NewRequest("POST", base+"/v1/audio/speech", strings.NewReader(`{"model":"mms","input":"hi"}`))
	req.Header.Set("Authorization", "Bearer client-key")
	req.Header.Set("Content-Type", "application/json")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	first := make([]byte, 4)
	got := make(chan string, 1)
	go func() { _, _ = io.ReadFull(resp.Body, first); got <- string(first) }()
	select {
	case g := <-got:
		if g != "RIFF" {
			t.Errorf("first chunk %q", g)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("the engine's answer is buffered")
	}
	close(hold)
	rest, _ := io.ReadAll(resp.Body)
	if string(rest) != "-engine" {
		t.Errorf("rest %q", rest)
	}
	for _, a := range eng.seenAuth() {
		if a != "Bearer eng-key" {
			t.Errorf("the engine must get its own key and not the client's: %q", a)
		}
	}
}

func TestVoicesOfARegisteredModel(t *testing.T) {
	eng := newEngine(t, "", nil)
	c := &cfg{doc: section("127.0.0.1", freePort(t), "")}
	_, base := startWith(t, c, "", nil, 0)
	register(t, base, "mms", eng.srv.URL, "")
	if code, body := do(t, "GET", base+"/v1/audio/voices/mms", "", nil); code != 200 || !strings.Contains(body, `"Eng"`) {
		t.Errorf("%d %s", code, body)
	}
}

func TestAStoppedEngineIsStartedOnDemandWithTheListenersAddress(t *testing.T) {
	eng := newEngine(t, "", nil)
	var proxyHost string
	fe := &fakeEngines{pkgs: map[string]string{"mms": "pkg.mms"}}
	c := &cfg{doc: section("127.0.0.1", freePort(t), "")}
	s, base := startWith(t, c, "", fe, 5*time.Second)
	fe.ensure = func(ctx context.Context, pkg, host string) error {
		proxyHost = host
		// The engine process registers itself some time after it starts.
		go func() {
			time.Sleep(200 * time.Millisecond)
			_, _ = do(t, "POST", host+RegisterPath, `{"model":"mms","url":"`+eng.srv.URL+`"}`, nil)
		}()
		return nil
	}
	code, body := do(t, "POST", base+"/v1/audio/speech", `{"model":"mms","input":"hi"}`, nil)
	if code != 200 || body != "RIFF-engine" {
		t.Fatalf("%d %q", code, body)
	}
	if proxyHost != s.ProxyHost() || !strings.HasPrefix(proxyHost, "http://127.0.0.1:") {
		t.Errorf("the engine must register with the listener on loopback: %q vs %q", proxyHost, s.ProxyHost())
	}
	if code, _ := do(t, "POST", base+"/v1/audio/speech", `{"model":"mms","input":"again"}`, nil); code != 200 || fe.calls.Load() != 1 {
		t.Errorf("a registered model must not start the engine again: %d, %d starts", code, fe.calls.Load())
	}
}

func TestStartingAnEngineCanFailOrNotRegister(t *testing.T) {
	fe := &fakeEngines{pkgs: map[string]string{"mms": "pkg.mms"}}
	c := &cfg{doc: section("127.0.0.1", freePort(t), "")}
	_, base := startWith(t, c, "", fe, 300*time.Millisecond)

	fe.ensure = func(context.Context, string, string) error { return errors.New("engine pkg.mms is not installed") }
	code, body := do(t, "POST", base+"/v1/audio/speech", `{"model":"mms","input":"hi"}`, nil)
	if code != 503 || !strings.Contains(body, "is not installed") {
		t.Errorf("a start that fails: %d %s", code, body)
	}
	fe.ensure = func(context.Context, string, string) error { return nil }
	code, body = do(t, "POST", base+"/v1/audio/speech", `{"model":"mms","input":"hi"}`, nil)
	if code != 503 || !strings.Contains(body, "did not register") {
		t.Errorf("an engine that never registers: %d %s", code, body)
	}
}

func TestAnEngineThatStoppedIsForgottenAndReported(t *testing.T) {
	eng := newEngine(t, "", nil)
	c := &cfg{doc: section("127.0.0.1", freePort(t), "")}
	_, base := startWith(t, c, "", nil, 0)
	register(t, base, "mms", eng.srv.URL, "")
	eng.srv.Close()
	code, body := do(t, "POST", base+"/v1/audio/speech", `{"model":"mms","input":"hi"}`, nil)
	if code != 502 || !strings.Contains(body, "did not answer") {
		t.Errorf("%d %s", code, body)
	}
	if _, list := do(t, "GET", base+RegisterPath, "", nil); strings.Contains(list, `"mms"`) {
		t.Errorf("a registration whose engine is gone must be dropped: %s", list)
	}
}

func TestModelsAreTheUnionOnceEach(t *testing.T) {
	fe := &fakeEngines{models: []string{"mms", "kokoro"}}
	c := &cfg{doc: section("127.0.0.1", freePort(t), "")}
	_, base := startWith(t, c, legacy(t, nil), fe, 0)
	live := newEngine(t, "", nil)
	register(t, base, "extra", live.srv.URL, "")
	_, body := do(t, "GET", base+"/v1/audio/models", "", nil)
	var doc struct{ Models []struct{ ID string } }
	if err := json.Unmarshal([]byte(body), &doc); err != nil {
		t.Fatal(err)
	}
	var ids []string
	for _, m := range doc.Models {
		ids = append(ids, m.ID)
	}
	if strings.Join(ids, ",") != "kokoro,mms,extra" {
		t.Errorf("models: %v", ids)
	}
}

func TestAModelNoEngineServesGoesToThePythonServer(t *testing.T) {
	fe := &fakeEngines{pkgs: map[string]string{"mms": "pkg.mms"}}
	c := &cfg{doc: section("127.0.0.1", freePort(t), "")}
	_, base := startWith(t, c, legacy(t, nil), fe, 0)
	if code, body := do(t, "POST", base+"/v1/audio/speech", `{"model":"kokoro","input":"hi"}`, nil); code != 200 || body != "RIFF-rest" {
		t.Errorf("an unknown model: %d %q", code, body)
	}
	if code, body := do(t, "POST", base+"/v1/audio/speech", `not json at all`, nil); code != 200 || body != "RIFF-rest" {
		t.Errorf("a body that is not JSON is the Python server's to refuse: %d %q", code, body)
	}
	if fe.calls.Load() != 0 {
		t.Errorf("no engine should have been started: %d", fe.calls.Load())
	}
}

func TestEnginesRegisterOnTheLoopbackAddressEvenWhenItListensOnEveryInterface(t *testing.T) {
	c := &cfg{doc: section("0.0.0.0", freePort(t), "sk-x")}
	s, _ := startWith(t, c, "", nil, 0)
	if h := s.ProxyHost(); !strings.HasPrefix(h, "http://127.0.0.1:") {
		t.Errorf("proxy host %q", h)
	}
	s.Stop()
	if h := s.ProxyHost(); h != "" {
		t.Errorf("a stopped listener has no address: %q", h)
	}
}

func TestAnEngineThatIsGoneIsNotListed(t *testing.T) {
	gone := newEngine(t, "", nil)
	live := newEngine(t, "", nil)
	c := &cfg{doc: section("127.0.0.1", freePort(t), "")}
	_, base := startWith(t, c, "", nil, 0)
	register(t, base, "gone", gone.srv.URL, "")
	register(t, base, "live", live.srv.URL, "")
	gone.srv.Close() // killed: it could not unregister
	_, models := do(t, "GET", base+"/v1/audio/models", "", nil)
	if strings.Contains(models, `"gone"`) || !strings.Contains(models, `"live"`) {
		t.Errorf("models: %s", models)
	}
	if _, list := do(t, "GET", base+RegisterPath, "", nil); strings.Contains(list, `"gone"`) || !strings.Contains(list, `"live"`) {
		t.Errorf("registrations: %s", list)
	}
}
