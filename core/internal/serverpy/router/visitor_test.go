package router

import (
	"bufio"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"testing/iotest"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/share"
)

const (
	prefix = "/tts_webui_extension.kitten_tts"
	// The connector forwards one name; the visitor's browser is on another.
	forwardedHost = "c-abc.qurl.site"
	visitorPage   = "https://q-xyz.qurl.site" + prefix + "/"
)

// gradioUpstream builds addresses as Gradio 5 does behind a proxy: from
// X-Forwarded-Host and X-Forwarded-Proto, plus GRADIO_ROOT_PATH.
func gradioUpstream(t *testing.T, finish <-chan struct{}) *httptest.Server {
	t.Helper()
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		root := r.Header.Get("X-Forwarded-Proto") + "://" + r.Header.Get("X-Forwarded-Host") + prefix
		file := root + "/gradio_api/file=/tmp/gradio/a.wav"
		if ae := r.Header.Get("Accept-Encoding"); ae != "" {
			// Stands for a compressed answer, which cannot be rewritten.
			w.Header().Set("Content-Encoding", "br")
		}
		switch r.URL.Path {
		case "/":
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			w.Header().Set("ETag", `"page"`)
			_, _ = io.WriteString(w, `<script>window.gradio_config = {"root":"`+root+`"};</script>`)
		case "/config":
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]string{"root": root, "from_host": "http://" + r.Host + "/x"})
		case "/gradio_api/queue/data":
			w.Header().Set("Content-Type", "text/event-stream; charset=utf-8")
			_, _ = io.WriteString(w, "data: {\"msg\":\"process_starts\"}\n\n")
			w.(http.Flusher).Flush()
			<-finish
			_, _ = io.WriteString(w, "data: {\"msg\":\"process_completed\",\"url\":\""+file+"\"}\n\n")
		case "/gradio_api/file=/tmp/gradio/a.wav":
			w.Header().Set("Content-Type", "application/json")
			_, _ = io.WriteString(w, `"`+file+`"`)
		case "/moved":
			http.Redirect(w, r, "http://"+r.Host+"/moved/", http.StatusTemporaryRedirect)
		default:
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(s.Close)
	return s
}

// visit is a request the connector delivers for a share-link visitor.
func visit(t *testing.T, gate *httptest.Server, path string) *http.Response {
	t.Helper()
	req, err := http.NewRequest(http.MethodGet, gate.URL+path, nil)
	if err != nil {
		t.Fatal(err)
	}
	req.Host = forwardedHost
	req.Header.Set("Accept-Encoding", "gzip, br")
	c := &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	resp, err := c.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { resp.Body.Close() })
	return resp
}

// onVisitorHost resolves an address as the visitor's browser does and fails if
// it leaves the host the page is on.
func onVisitorHost(t *testing.T, address string) string {
	t.Helper()
	page, _ := url.Parse(visitorPage)
	u, err := page.Parse(address)
	if err != nil || u.Host != page.Host || u.Scheme != "https" {
		t.Errorf("%q does not resolve on the visitor's host: %v %v", address, u, err)
		return ""
	}
	return u.EscapedPath()
}

func TestVisitorGetsNoForeignHostAddresses(t *testing.T) {
	finish := make(chan struct{})
	up := gradioUpstream(t, finish)
	rt, _ := newFront(t, map[string]string{prefix: up.URL})
	gate := httptest.NewServer(share.Gate(rt, "127.0.0.1:7771"))
	t.Cleanup(gate.Close)

	for _, path := range []string{"/", "/config"} {
		resp := visit(t, gate, prefix+path)
		b, err := io.ReadAll(resp.Body)
		if err != nil {
			t.Fatal(err)
		}
		if strings.Contains(string(b), "qurl.site") || !strings.Contains(string(b), `"root":"`+prefix+`"`) {
			t.Errorf("%s: %s", path, b)
		}
		if resp.Header.Get("Content-Encoding") != "" || resp.Header.Get("ETag") != "" {
			t.Errorf("%s: headers %v", path, resp.Header)
		}
	}

	// The live stream: the first message must arrive while the run goes on.
	resp := visit(t, gate, prefix+"/gradio_api/queue/data")
	lines := bufio.NewReader(resp.Body)
	first := make(chan string, 1)
	go func() {
		line, _ := lines.ReadString('\n')
		first <- line
	}()
	select {
	case line := <-first:
		if !strings.Contains(line, "process_starts") {
			t.Fatalf("first message: %q", line)
		}
	case <-time.After(5 * time.Second):
		close(finish)
		t.Fatal("the live stream is held back")
	}
	close(finish)
	rest, err := io.ReadAll(lines)
	if err != nil {
		t.Fatal(err)
	}
	_, data, ok := strings.Cut(string(rest), "data: ")
	var msg struct{ URL string }
	if !ok || json.Unmarshal([]byte(data), &msg) != nil {
		t.Fatalf("result message: %q", rest)
	}
	// The audio loads from the page's own host, and the path is served.
	path := onVisitorHost(t, msg.URL)
	if resp := visit(t, gate, path); resp.StatusCode != http.StatusOK {
		t.Errorf("%s: %d", path, resp.StatusCode)
	} else if b, _ := io.ReadAll(resp.Body); !strings.Contains(string(b), forwardedHost) {
		t.Errorf("a file was changed: %s", b)
	}

	moved := visit(t, gate, prefix+"/moved")
	if loc := moved.Header.Get("Location"); moved.StatusCode != http.StatusTemporaryRedirect || loc != "/moved/" {
		t.Errorf("redirect: %d %q", moved.StatusCode, loc)
	}
}

// Someone who is not a visitor gets the upstream's answer unchanged.
func TestOthersKeepTheUpstreamsAddresses(t *testing.T) {
	up := gradioUpstream(t, nil)
	_, front := newFront(t, map[string]string{prefix: up.URL})
	req, _ := http.NewRequest(http.MethodGet, front.URL+prefix+"/config", nil)
	req.Host = forwardedHost
	resp, err := (&http.Transport{DisableCompression: true}).RoundTrip(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(resp.Body)
	if !strings.Contains(string(b), `"root":"http://`+forwardedHost+prefix+`"`) {
		t.Errorf("%s", b)
	}
}

func TestReplacerAcrossReads(t *testing.T) {
	const in = "a https://h.example/f http://h.example/g https://h.exam http"
	const want = "a /f /g https://h.exam http"
	old := [][]byte{[]byte("https://h.example"), []byte("http://h.example")}
	for name, src := range map[string]io.Reader{
		"whole":       strings.NewReader(in),
		"byte a time": iotest.OneByteReader(strings.NewReader(in)),
		"data+EOF":    iotest.DataErrReader(strings.NewReader(in)),
	} {
		got, err := io.ReadAll(iotest.OneByteReader(&replacer{src: io.NopCloser(src), old: old}))
		if err != nil || string(got) != want {
			t.Errorf("%s: %q, %v", name, got, err)
		}
	}
}
