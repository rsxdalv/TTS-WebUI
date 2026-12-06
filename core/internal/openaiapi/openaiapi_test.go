package openaiapi

import (
	"encoding/json"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync"
	"testing"
)

// cfg is a config.json that tests can change.
type cfg struct {
	mu  sync.Mutex
	doc string
}

func (c *cfg) Load() ([]byte, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	return []byte(c.doc), nil
}

func (c *cfg) set(doc string) {
	c.mu.Lock()
	c.doc = doc
	c.mu.Unlock()
}

func freePort(t *testing.T) int {
	t.Helper()
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer l.Close()
	return l.Addr().(*net.TCPAddr).Port
}

func section(host string, port int, key string) string {
	k := ""
	if key != "" {
		k = `,"api_key":"` + key + `"`
	}
	return `{"` + Section + `":{"host":"` + host + `","port":` + strconv.Itoa(port) + k + `}}`
}

func start(t *testing.T, c *cfg, env map[string]string) (*Server, string) {
	t.Helper()
	s := New(Options{Config: c, Lookup: func(k string) string { return env[k] }})
	st, err := s.Start()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { s.Stop() })
	return s, "http://" + st.Bound
}

func get(t *testing.T, url string, hdr map[string]string) (int, string) {
	t.Helper()
	req, _ := http.NewRequest("GET", url, nil)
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

func TestKeyIsRequiredAndOnlyAsABearerHeader(t *testing.T) {
	c := &cfg{doc: section("127.0.0.1", freePort(t), "sk-secret")}
	_, base := start(t, c, nil)
	if code, body := get(t, base+"/", nil); code != 200 || !strings.Contains(body, InfoText) {
		t.Errorf("the root page is public: %d %s", code, body)
	}
	if code, _ := get(t, base+"/docs", nil); code != 401 {
		t.Errorf("there is no public docs page any more, and a key is set: %d", code)
	}
	for name, h := range map[string]map[string]string{"no key": nil, "wrong key": {"Authorization": "Bearer nope"}, "not bearer": {"Authorization": "sk-secret"}} {
		if code, _ := get(t, base+"/v1/audio/models", h); code != 401 {
			t.Errorf("%s: %d", name, code)
		}
	}
	if code, _ := get(t, base+"/v1/audio/models?api_key=sk-secret", nil); code != 401 {
		t.Errorf("a key in the URL must not be accepted: %d", code)
	}
	if code, body := get(t, base+"/v1/audio/models", map[string]string{"Authorization": "Bearer sk-secret"}); code != 200 || !strings.Contains(body, `"models"`) {
		t.Errorf("with the key: %d %s", code, body)
	}
}

func TestKeyChangesApplyWithoutARestartAndTheEnvironmentWins(t *testing.T) {
	c := &cfg{doc: section("127.0.0.1", freePort(t), "")}
	env := map[string]string{}
	s, base := start(t, c, env)
	if code, _ := get(t, base+"/v1/audio/models", nil); code != 200 {
		t.Fatalf("no key set: %d", code)
	}
	c.set(section("127.0.0.1", s.Status().Port, "sk-new"))
	s.settingsFresh()
	if code, _ := get(t, base+"/v1/audio/models", nil); code != 401 {
		t.Errorf("the saved key must apply at once: %d", code)
	}
	env["OPENAI_API_KEY"] = "sk-env"
	if code, _ := get(t, base+"/v1/audio/models", map[string]string{"Authorization": "Bearer sk-new"}); code != 401 {
		t.Errorf("the environment key replaces the saved one: %d", code)
	}
	if code, _ := get(t, base+"/v1/audio/models", map[string]string{"Authorization": "Bearer sk-env"}); code != 200 {
		t.Errorf("the environment key works: %d", code)
	}
}

func TestWithoutAKeyItListensOnThisMachineOnly(t *testing.T) {
	c := &cfg{doc: section("0.0.0.0", freePort(t), "")}
	s, _ := start(t, c, nil)
	st := s.Status()
	if !st.Limited || !strings.HasPrefix(st.Bound, "127.0.0.1:") {
		t.Errorf("no key and host 0.0.0.0 must bind to loopback: %+v", st)
	}
	c2 := &cfg{doc: section("0.0.0.0", freePort(t), "sk-x")}
	s2, _ := start(t, c2, nil)
	if st := s2.Status(); st.Limited || strings.HasPrefix(st.Bound, "127.0.0.1:") {
		t.Errorf("with a key the configured host is used: %+v", st)
	}
}

func TestAModelNoEngineServesIsNotFoundAndTheListsAreEmpty(t *testing.T) {
	c := &cfg{doc: section("127.0.0.1", freePort(t), "")}
	_, base := start(t, c, nil)
	if code, body := get(t, base+"/v1/audio/models", nil); code != 200 || !strings.Contains(body, `"models":[]`) {
		t.Errorf("models: %d %s", code, body)
	}
	if code, body := get(t, base+"/v1/audio/voices/kokoro", nil); code != 404 || !strings.Contains(body, "does not exist") {
		t.Errorf("voices of a model nobody serves: %d %s", code, body)
	}
	post := func(body string) (int, string) {
		resp, err := http.Post(base+"/v1/audio/speech", "application/json", strings.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		b, _ := io.ReadAll(resp.Body)
		return resp.StatusCode, string(b)
	}
	var e struct {
		Error struct{ Message, Type string }
	}
	code, b := post(`{"model":"kokoro","input":"hi"}`)
	if code != 404 || json.Unmarshal([]byte(b), &e) != nil || !strings.Contains(e.Error.Message, "kokoro") {
		t.Errorf("speech for a model nobody serves: %d %s", code, b)
	}
	if code, b := post(`{}`); code != 400 || !strings.Contains(b, "model is required") {
		t.Errorf("speech without a model: %d %s", code, b)
	}
	if code, _ := get(t, base+"/v1/anything/else", nil); code != 404 {
		t.Errorf("an unknown route: %d", code)
	}
}

func TestCORSPreflightNeedsNoKey(t *testing.T) {
	c := &cfg{doc: section("127.0.0.1", freePort(t), "sk-secret")}
	_, base := start(t, c, nil)
	req, _ := http.NewRequest("OPTIONS", base+"/v1/audio/speech", nil)
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode != 204 || resp.Header.Get("Access-Control-Allow-Origin") != "*" || resp.Header.Get("Access-Control-Allow-Credentials") != "" {
		t.Errorf("preflight: %d %v", resp.StatusCode, resp.Header)
	}
}

func TestStartStopRestartAndAPortInUse(t *testing.T) {
	port := freePort(t)
	c := &cfg{doc: section("127.0.0.1", port, "")}
	s, base := start(t, c, nil)
	if st, err := s.Start(); err != nil || !st.Running {
		t.Fatalf("starting a running listener: %+v %v", st, err)
	}
	if st := s.Stop(); st.Running {
		t.Fatalf("stop: %+v", st)
	}
	if _, err := http.Get(base + "/"); err == nil {
		t.Error("a stopped listener must refuse connections")
	}
	port2 := freePort(t)
	c.set(section("127.0.0.1", port2, ""))
	if st, err := s.Restart(); err != nil || st.Port != port2 || !st.Running {
		t.Fatalf("restart on the new port: %+v %v", st, err)
	}
	other := New(Options{Config: c})
	if _, err := other.Start(); err == nil || !strings.Contains(err.Error(), "cannot listen") {
		t.Errorf("a port in use must be an error that says so: %v", err)
	}
}

func TestControlAPINeedsTheToken(t *testing.T) {
	c := &cfg{doc: section("127.0.0.1", freePort(t), "")}
	s := New(Options{Config: c})
	ctl := httptest.NewServer(s.Handler("tok"))
	defer ctl.Close()
	defer s.Stop()
	do := func(method, path, token string) (int, string) {
		req, _ := http.NewRequest(method, ctl.URL+Prefix+path, nil)
		if token != "" {
			req.Header.Set(TokenHeader, token)
		}
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		b, _ := io.ReadAll(resp.Body)
		return resp.StatusCode, string(b)
	}
	for _, p := range [][2]string{{"GET", "status"}, {"POST", "start"}, {"POST", "stop"}} {
		if code, _ := do(p[0], p[1], ""); code != 403 {
			t.Errorf("%s %s without a token: %d", p[0], p[1], code)
		}
		if code, _ := do(p[0], p[1], "wrong"); code != 403 {
			t.Errorf("%s %s with a wrong token: %d", p[0], p[1], code)
		}
	}
	if code, body := do("POST", "start", "tok"); code != 200 || !strings.Contains(body, `"running":true`) {
		t.Errorf("start: %d %s", code, body)
	}
	if code, body := do("GET", "status", "tok"); code != 200 || !strings.Contains(body, `"running":true`) {
		t.Errorf("status: %d %s", code, body)
	}
	if code, body := do("POST", "stop", "tok"); code != 200 || !strings.Contains(body, `"running":false`) {
		t.Errorf("stop: %d %s", code, body)
	}
}

func TestReadSettingsDefaultsAndAutoStart(t *testing.T) {
	if s := ReadSettings([]byte(`{}`)); s.Host != DefaultHost || s.Port != DefaultPort || s.Key != "" || s.AutoStart {
		t.Errorf("defaults: %+v", s)
	}
	if s := ReadSettings([]byte(`not json`)); s.Port != DefaultPort {
		t.Errorf("unreadable: %+v", s)
	}
	s := New(Options{Config: &cfg{doc: `{"` + Section + `":{"auto_start":true}}`}})
	if !s.WantsAutoStart() {
		t.Error("auto_start in the settings")
	}
	s = New(Options{Config: &cfg{doc: `{}`}, Lookup: func(k string) string {
		if k == "AUTO_ACTIVATE_OPENAI_API" {
			return "1"
		}
		return ""
	}})
	if !s.WantsAutoStart() {
		t.Error("AUTO_ACTIVATE_OPENAI_API=1")
	}
}
