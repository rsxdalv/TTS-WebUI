package react_ui_backend

import (
	"encoding/json"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/share"
)

// visitorFixture is a front with every route a share-link visitor is kept from
// (or answered in part), in front of a control API whose answers hold strings
// only the owner may see.
type visitorFixture struct {
	front http.Handler // what this computer and the network reach
	gate  http.Handler // what a share link reaches
	root  string       // the install folder, as it reads inside JSON
	cache string       // the Hugging Face cache folder, likewise
}

// speechFailure is what the control API answers a generate call with; a test sets it.
type speechFailure struct {
	status int
	text   string
}

func newVisitorFixture(t *testing.T, mode PrivilegedMode, speech *speechFailure) visitorFixture {
	t.Helper()
	root := exportFixture(t)
	for _, dir := range []string{"outputs", "platforms/audiocpp"} {
		if err := os.MkdirAll(filepath.Join(root, filepath.FromSlash(dir)), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.WriteFile(filepath.Join(root, "platforms", "audiocpp", "a.bin"), []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	// A default model kept under the XDG cache, which is listed by its full folder.
	if err := os.WriteFile(filepath.Join(root, "extensions.json"), []byte(`{"tabsInGroups":{"g":[{"package_name":"p","name":"n",`+
		`"default_models":[{"repo":"a/b","xdg_dir":"suno","files":["x"],"size":1}]}]}}`), 0o644); err != nil {
		t.Fatal(err)
	}
	cache := t.TempDir()
	t.Setenv("XDG_CACHE_HOME", filepath.Join(t.TempDir(), "owner-cache"))
	t.Setenv("HF_HUB_CACHE", cache)
	t.Setenv("HUGGINGFACE_HUB_CACHE", cache)

	var apiPort string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		answer := `"ok"`
		switch r.URL.Path {
		case "/api/logs/files":
			answer = `["install-owner-pc.log"]`
		case "/api/logs/read":
			answer = `"error in C:\\Users\\owner\\app"`
		case "/api/pip/list":
			answer = `[{"name":"owner-package","version":"1"}]`
		case "/api/env/model-locations":
			answer = `{"hf_home":"D:\\owner-models"}`
		case "/api/launcher/info":
			answer = `{"launcherPort":47123}`
		case "/api/openai/endpoints":
			answer = `[{"name":"nas","url":"http://192.168.1.20:8000/v1","model":"tts-1","voice":"alloy","has_key":true}]`
		case "/api/minimax/settings":
			answer = `{"base_url":"https://proxy.owner.lan","model":"speech-02","voice":"narrator","has_key":true,"key_source":"env"}`
		case "/api/openai/speech", "/api/minimax/speech":
			if speech != nil && speech.status != 0 {
				w.WriteHeader(speech.status)
				b, _ := json.Marshal(map[string]string{"error": speech.text})
				answer = string(b)
			}
		case "/api/config":
			answer = `{"extension_openai_tts_api":{"host":"127.0.0.1","port":` + apiPort + `,"api_key":"k"}}`
		case "/api/openai-api/status":
			answer = `{"running":true,"bound":"127.0.0.1:` + apiPort + `"}`
		case "/":
			answer = `"OpenAI-compatible"`
		case "/tts_webui/proxy/register":
			answer = `{"registrations":[{"model":"m","url":"http://127.0.0.1:47999"}]}`
		}
		_, _ = io.WriteString(w, answer)
	}))
	t.Cleanup(srv.Close)
	_, apiPort, _ = net.SplitHostPort(srv.Listener.Addr().String())

	core := &Core{}
	core.Set(srv.URL, fakeToken)
	front, err := NewHandler(Config{Root: root, Port: 7770, Core: core, Privileged: mode, ControlPort: 7999, LAN: true,
		Routes: routes(t, "core-pip,core-logs,core-model-locations,core-launcher,core-openai,core-minimax,core-openai-api,go-disk,go-hf-cache,go-model-download")})
	if err != nil {
		t.Fatal(err)
	}
	front.(*handler).lan.lookup = func() ([]net.IP, error) { return []net.IP{net.ParseIP("192.168.1.5")}, nil }
	inJSON := func(s string) string {
		b, _ := json.Marshal(s)
		return strings.Trim(string(b), `"`)
	}
	return visitorFixture{front: front, gate: share.Gate(front, "127.0.0.1:7771"), root: inJSON(root), cache: inJSON(cache)}
}

func (f visitorFixture) visitor(method, path, body string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, "http://x"+path, strings.NewReader(body))
	r.Host, r.RemoteAddr = "abc.qurl.site", "127.0.0.1:5555"
	if method != "GET" && method != "HEAD" {
		r.Header.Set("Content-Type", "application/json")
		r.Header.Set("Origin", "https://abc.qurl.site")
	}
	w := httptest.NewRecorder()
	f.gate.ServeHTTP(w, r)
	return w
}

// owners are the two who are not visitors: this computer and a network device.
var owners = map[string]string{"127.0.0.1:7770": "127.0.0.1:5555", "192.168.1.5:7770": "192.168.1.9:5555"}

func (f visitorFixture) owner(method, host, peer, path, body string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, "http://x"+path, strings.NewReader(body))
	r.Host, r.RemoteAddr = host, peer
	if method != "GET" {
		r.Header.Set("Content-Type", "application/json")
		r.Header.Set("Origin", "http://"+host)
	}
	w := httptest.NewRecorder()
	f.front.ServeHTTP(w, r)
	return w
}

var privilegedModes = []PrivilegedMode{PrivilegedLocal, PrivilegedOpen, PrivilegedBlocked}

// The logs, folder paths, package list and listener settings describe the
// owner's machine. A visitor gets none of them; this computer and the network
// still do.
func TestShareVisitorCannotReadTheOwnersMachine(t *testing.T) {
	for _, mode := range privilegedModes {
		f := newVisitorFixture(t, mode, nil)
		for _, c := range []struct{ path, secret string }{
			{"/api/go-data/logs/files", "install-owner-pc.log"},
			{"/api/go-data/logs/read?file=a.log", `C:\\Users\\owner`},
			{"/api/go-data/logs/pip-logs", "ok"},
			{"/api/go-data/logs/stats", "ok"},
			{"/api/go-data/logs/summary", "ok"},
			{"/api/go-data/logs/info?file=a.log", "ok"},
			{"/api/go-data/logs/analyze?file=a.log", "ok"},
			{"/api/go-data/disk", f.root},
			{"/api/go-data/disk/usage", f.root},
			{"/api/go-data/disk/platforms", f.root},
			{"/api/go-data/disk/platforms?fresh=1", f.root},
			{"/api/go-data/hf-cache/scan", f.cache},
			{"/api/go-data/model-locations", "owner-models"},
			{"/api/go-data/openai-api", `"api_key_set":true`},
			{"/api/go-data/openai-api/backend", "127.0.0.1:47999"},
			{"/api/go-data/pip-list", "owner-package"},
		} {
			for _, method := range []string{"GET", "HEAD"} {
				w := f.visitor(method, c.path, "")
				// The router itself answers HEAD 404 where a handler names GET only; either way nothing is told.
				refused := w.Code == http.StatusForbidden && strings.Contains(w.Body.String(), "share link")
				if !refused && !(method == "HEAD" && w.Code == http.StatusNotFound) {
					t.Errorf("%s, visitor %s %s: %d %s", mode, method, c.path, w.Code, w.Body.String())
				}
				if method == "GET" && strings.Contains(w.Body.String(), c.secret) && c.secret != "ok" {
					t.Errorf("%s, visitor %s: the answer holds %q", mode, c.path, c.secret)
				}
			}
			for host, peer := range owners {
				w := f.owner("GET", host, peer, c.path, "")
				if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), c.secret) {
					t.Errorf("%s, %s %s: %d %s", mode, peer, c.path, w.Code, w.Body.String())
				}
			}
		}
		// Pages show a first-use download with this one; it names no folder.
		if w := f.visitor("GET", "/api/go-data/hf-cache/downloading", ""); w.Code != http.StatusOK {
			t.Errorf("%s, downloading: %d %s", mode, w.Code, w.Body.String())
		}
	}
}

// The synthesis pages still work for a visitor, told only what they need.
func TestShareVisitorGetsPartOfAnAnswer(t *testing.T) {
	for _, mode := range privilegedModes {
		f := newVisitorFixture(t, mode, nil)
		for _, c := range []struct {
			path, want string
			private    []string
		}{
			{"/api/go-data/openai/endpoints", `[{"name":"nas","model":"tts-1","voice":"alloy"}]`, []string{"192.168.1.20", "has_key"}},
			{"/api/go-data/minimax/settings", `{"model":"speech-02","voice":"narrator","has_key":true}`, []string{"proxy.owner.lan", "key_source"}},
			{"/api/go-data/launcher", `{}`, []string{"47123"}},
		} {
			w := f.visitor("GET", c.path, "")
			if w.Code != http.StatusOK || strings.TrimSpace(w.Body.String()) != c.want {
				t.Errorf("%s, visitor %s: %d %s", mode, c.path, w.Code, w.Body.String())
			}
			head := f.visitor("HEAD", c.path, "")
			for _, s := range c.private {
				if strings.Contains(head.Body.String(), s) {
					t.Errorf("%s, visitor HEAD %s: the answer holds %q", mode, c.path, s)
				}
			}
			for host, peer := range owners {
				w := f.owner("GET", host, peer, c.path, "")
				for _, s := range c.private {
					if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), s) {
						t.Errorf("%s, %s %s: %q is missing: %d %s", mode, peer, c.path, s, w.Code, w.Body.String())
					}
				}
			}
		}
	}
}

// The list of default models stays, without the folder that names the owner.
func TestShareVisitorDefaultModelsNameNoOwnerFolder(t *testing.T) {
	f := newVisitorFixture(t, PrivilegedBlocked, nil)
	const path = "/api/go-data/default-models"
	w := f.visitor("GET", path, "")
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), `"where":"the cache folder, under suno"`) {
		t.Errorf("visitor: %d %s", w.Code, w.Body.String())
	}
	if strings.Contains(w.Body.String(), "owner-cache") {
		t.Errorf("visitor: %s", w.Body.String())
	}
	for host, peer := range owners {
		if w := f.owner("GET", host, peer, path, ""); w.Code != http.StatusOK || !strings.Contains(w.Body.String(), "owner-cache") {
			t.Errorf("%s: %d %s", peer, w.Code, w.Body.String())
		}
	}
}

// A failed generate call names the address it went to. The owner is told; a
// visitor is not. What is wrong with the request itself, both are told.
func TestShareVisitorSpeechErrorsNameNoAddress(t *testing.T) {
	speech := &speechFailure{}
	f := newVisitorFixture(t, PrivilegedBlocked, speech)
	for _, path := range []string{"/api/go-data/openai/speech", "/api/go-data/minimax/speech"} {
		for _, c := range []struct {
			status          int
			text            string
			visitorMayRead  bool
			visitorContains string
		}{
			{0, "", true, `"ok"`},
			{400, "the text is empty", true, "the text is empty"},
			{502, "cannot reach 192.168.1.20:8000: refused", false, "the speech could not be made"},
			{500, "open D:\\\\owner\\\\x: denied", false, "the speech could not be made"},
		} {
			speech.status, speech.text = c.status, c.text
			want := c.status
			if want == 0 {
				want = http.StatusOK
			}
			w := f.visitor("POST", path, "{}")
			if w.Code != want || !strings.Contains(w.Body.String(), c.visitorContains) {
				t.Errorf("visitor %s %d: %d %s", path, c.status, w.Code, w.Body.String())
			}
			if !c.visitorMayRead && (strings.Contains(w.Body.String(), "192.168") || strings.Contains(w.Body.String(), "owner")) {
				t.Errorf("visitor %s %d: %s", path, c.status, w.Body.String())
			}
			for host, peer := range owners {
				w := f.owner("POST", host, peer, path, "{}")
				if w.Code != want || (c.text != "" && !strings.Contains(w.Body.String(), strings.Split(c.text, `\`)[0])) {
					t.Errorf("%s %s %d: %d %s", peer, path, c.status, w.Code, w.Body.String())
				}
			}
		}
	}
}
