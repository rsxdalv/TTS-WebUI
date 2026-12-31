package share

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"os/signal"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"
)

// The test binary stands in for qurl: with TTS_FAKE_QURL set it behaves as the
// CLI does for the commands the manager runs, and publishes nothing.
func TestMain(m *testing.M) {
	if mode := os.Getenv("TTS_FAKE_QURL"); mode != "" {
		fakeQURL(mode, os.Args[1:])
		return
	}
	os.Exit(m.Run())
}

func fakeQURL(mode string, args []string) {
	if f, err := os.OpenFile(os.Getenv("TTS_FAKE_QURL_LOG"), os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o600); err == nil {
		fmt.Fprintln(f, strings.Join(args, " "))
		f.Close()
	}
	switch args[0] {
	case "publish":
		if mode == "fail" {
			fmt.Fprintln(os.Stderr, "Error: the service is unavailable")
			os.Exit(11)
		}
		if f, err := os.OpenFile(os.Getenv("TTS_FAKE_QURL_LOG"), os.O_APPEND|os.O_WRONLY, 0o600); err == nil {
			fmt.Fprintf(f, "state=%s\n", os.Getenv("QURL_CONNECTOR_STATE_DIR"))
			f.Close()
		}
		stop := make(chan os.Signal, 1)
		signal.Notify(stop, os.Interrupt)
		fmt.Fprintln(os.Stderr, "starting {not json}")
		fmt.Println("{\n  \"crid\": \"crid-1\",\n  \"terms_notice\": \"the terms\"\n}")
		select {
		case <-stop:
		case <-time.After(time.Minute):
		}
	case "share":
		fmt.Println(`{"qurl":"https://qurl.link/#abc","expires_at":"2026-12-23T11:00:00Z","single_use":true}`)
	case "delete":
		fmt.Println(`{"id":"crid-1","deleted":true}`)
	}
}

func fakeManager(t *testing.T, mode string) (*Manager, string) {
	t.Helper()
	log := filepath.Join(t.TempDir(), "calls")
	t.Setenv("TTS_FAKE_QURL", mode)
	t.Setenv("TTS_FAKE_QURL_LOG", log)
	m := New()
	m.Port = 0
	m.Find = func() (string, error) { return os.Args[0], nil }
	m.SetUpstream(http.NotFoundHandler(), t.TempDir())
	t.Cleanup(m.Close)
	return m, log
}

func waitFor(t *testing.T, m *Manager, want State) Status {
	t.Helper()
	for range 200 {
		if s := m.Status(); s.State == want {
			return s
		}
		time.Sleep(50 * time.Millisecond)
	}
	t.Fatalf("state never became %q: %+v", want, m.Status())
	return Status{}
}

func TestShareLinkStop(t *testing.T) {
	m, log := fakeManager(t, "ok")
	if _, err := m.Link(context.Background(), "1h"); err != ErrNotOn {
		t.Fatalf("link while off: %v", err)
	}
	if err := m.Start(); err != nil {
		t.Fatal(err)
	}
	if err := m.Start(); err != ErrBusy {
		t.Fatalf("second start: %v", err)
	}
	if s := waitFor(t, m, On); s.Notice != "the terms" {
		t.Errorf("notice = %q", s.Notice)
	}
	link, err := m.Link(context.Background(), "1h")
	if err != nil || link.URL != "https://qurl.link/#abc" || !link.SingleUse {
		t.Fatalf("link = %+v, %v", link, err)
	}
	if _, err := m.Link(context.Background(), "900h"); err != ErrBadTTL {
		t.Errorf("bad ttl: %v", err)
	}
	m.Stop()
	if s := m.Status(); s.State != Off || s.Error != "" {
		t.Errorf("after stop: %+v", s)
	}
	b, _ := os.ReadFile(log)
	for _, want := range []string{"--foreground -o json", "share crid-1 --ttl 1h", "delete crid-1 --yes"} {
		if !strings.Contains(string(b), want) {
			t.Errorf("qurl was not run with %q:\n%s", want, b)
		}
	}
}

func TestShareFailureClosesTheGate(t *testing.T) {
	m, _ := fakeManager(t, "fail")
	ln, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	m.Port = ln.Addr().(*net.TCPAddr).Port
	ln.Close()
	if err := m.Start(); err != nil {
		t.Fatal(err)
	}
	if s := waitFor(t, m, Off); !strings.Contains(s.Error, "the service is unavailable") {
		t.Errorf("error = %q", s.Error)
	}
	ln, err = net.Listen("tcp4", fmt.Sprintf("127.0.0.1:%d", m.Port))
	if err != nil {
		t.Fatalf("the gate is still listening: %v", err)
	}
	ln.Close()
}

func TestInstallKeepsOnlyTheExpectedDownload(t *testing.T) {
	var archive bytes.Buffer
	gz := gzip.NewWriter(&archive)
	tw := tar.NewWriter(gz)
	_ = tw.WriteHeader(&tar.Header{Name: binaryName(), Mode: 0o755, Size: 4, Typeflag: tar.TypeReg})
	_, _ = tw.Write([]byte("qurl"))
	_ = tw.Close()
	_ = gz.Close()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write(archive.Bytes()) }))
	defer srv.Close()

	good := fmt.Sprintf("%x", sha256.Sum256(archive.Bytes()))
	for _, c := range []struct {
		sum  string
		want bool
	}{{strings.Repeat("0", 64), false}, {good, true}} {
		m := New()
		m.Find = func() (string, error) { return "", ErrNotInstalled }
		m.BaseURL = srv.URL
		m.Assets = map[string]asset{runtime.GOOS + "/" + runtime.GOARCH: {"qurl.tar.gz", c.sum}}
		m.SetUpstream(http.NotFoundHandler(), t.TempDir())
		if s := m.Status(); s.Installed || s.Download != Version {
			t.Fatalf("before: %+v", s)
		}
		if err := m.Start(); err != ErrNotInstalled || m.Status().Installed {
			t.Fatalf("turning sharing on must not download qurl: %v", err)
		}
		err := m.Install(context.Background())
		if (err == nil) != c.want || m.Status().Installed != c.want {
			t.Errorf("sum %.8s: err = %v, installed = %v", c.sum, err, m.Status().Installed)
		}
	}
}

func TestChildEnvLeavesSecretsOut(t *testing.T) {
	got := childEnv([]string{"PATH=/bin", "HF_TOKEN=x", "OPENAI_API_KEY=x", "GRADIO_AUTH=a:b", "QURL_API_KEY=q"})
	if strings.Join(got, " ") != "PATH=/bin QURL_API_KEY=q" {
		t.Errorf("env = %v", got)
	}
}

func TestGate(t *testing.T) {
	var seen *http.Request
	gate := Gate(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seen = r
		_, _ = io.WriteString(w, "ok")
	}), "127.0.0.1:7771")
	for _, c := range []struct {
		name, host string
		header     map[string]string
		want       int
	}{
		{"public host", "abc.qurl.site", nil, 200},
		{"rewritten host", "127.0.0.1:7771", nil, 200},
		{"rebound name", "evil.example:7771", nil, 400},
		{"lookalike", "qurl.site.evil.example", nil, 400},
		{"same host origin", "abc.qurl.site", map[string]string{"Origin": "https://abc.qurl.site"}, 200},
		{"session origin", "abc.qurl.site", map[string]string{"Origin": "https://q-1.qurl.site", "Sec-Fetch-Site": "same-origin"}, 200},
		{"another publisher", "abc.qurl.site", map[string]string{"Origin": "https://q-2.qurl.site", "Sec-Fetch-Site": "same-site"}, 403},
		{"cross site", "abc.qurl.site", map[string]string{"Origin": "https://evil.example"}, 403},
		{"websocket", "abc.qurl.site", map[string]string{"Origin": "https://q-1.qurl.site", "Upgrade": "websocket"}, 200},
		{"foreign websocket", "abc.qurl.site", map[string]string{"Origin": "https://evil.example", "Upgrade": "websocket"}, 403},
	} {
		seen = nil
		r := httptest.NewRequest("POST", "http://x/api/x", nil)
		r.Host, r.RemoteAddr = c.host, "127.0.0.1:5555"
		for k, v := range c.header {
			r.Header.Set(k, v)
		}
		w := httptest.NewRecorder()
		gate.ServeHTTP(w, r)
		if w.Code != c.want {
			t.Errorf("%s: %d, want %d", c.name, w.Code, c.want)
			continue
		}
		if c.want == 200 && (!IsVisitor(seen.Context()) || strings.HasPrefix(seen.RemoteAddr, "127.")) {
			t.Errorf("%s: not marked as a visitor", c.name)
		}
	}
}
