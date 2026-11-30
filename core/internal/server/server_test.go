package server_test

import (
	"encoding/json"
	"io"
	"net"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/server"
)

// newTestServer binds a free port, creates a Server with that port, and
// returns both. The test server is closed via t.Cleanup.
func newTestServer(t *testing.T) (*server.Server, *httptest.Server) {
	t.Helper()

	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("listen: %v", err)
	}
	port := l.Addr().(*net.TCPAddr).Port

	srv, err := server.New(port)
	if err != nil {
		l.Close()
		t.Fatalf("server.New: %v", err)
	}

	ts := &httptest.Server{
		Listener: l,
		Config:   &http.Server{Handler: withPage(srv)},
	}
	ts.Start()
	t.Cleanup(ts.Close)
	return srv, ts
}

// withPage is the test's stand-in for the page the control port's UI serves: a
// request for "/" sets the token cookie, as every document does there. The server
// has no page of its own.
func withPage(srv *server.Server) http.Handler {
	api := srv.Handler()
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/" {
			srv.SetTokenCookie(w, r)
			w.WriteHeader(http.StatusOK)
			return
		}
		api.ServeHTTP(w, r)
	})
}

func get(t *testing.T, ts *httptest.Server, path string, headers map[string]string) *http.Response {
	t.Helper()
	req, err := http.NewRequest("GET", ts.URL+path, nil)
	if err != nil {
		t.Fatalf("http.NewRequest: %v", err)
	}
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	resp, err := ts.Client().Do(req)
	if err != nil {
		t.Fatalf("Do: %v", err)
	}
	return resp
}

// Health names each start of the server, so a page can tell a restart; the
// name must not give away the token.
func TestHealth_BootIDDiffersAndIsNotTheToken(t *testing.T) {
	boot := func() (string, string) {
		srv, ts := newTestServer(t)
		resp := get(t, ts, "/api/health", nil)
		defer resp.Body.Close()
		var h struct {
			Boot string `json:"boot"`
		}
		if err := json.NewDecoder(resp.Body).Decode(&h); err != nil {
			t.Fatal(err)
		}
		return h.Boot, srv.Token()
	}
	b1, tok1 := boot()
	b2, _ := boot()
	if b1 == "" || b1 == b2 {
		t.Fatalf("boot ids %q and %q should be set and differ", b1, b2)
	}
	if strings.Contains(tok1, b1) || strings.Contains(b1, tok1[:8]) {
		t.Fatal("the boot id is derived from the token")
	}
}

func TestHealth_NoToken(t *testing.T) {
	_, ts := newTestServer(t)
	resp := get(t, ts, "/api/health", nil)
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Errorf("GET /api/health status = %d, want 200", resp.StatusCode)
	}
	body, _ := io.ReadAll(resp.Body)
	if !strings.Contains(string(body), `"ok":true`) {
		t.Errorf("body = %q, want contains ok:true", body)
	}
}

func TestAPIRequiresToken(t *testing.T) {
	srv, ts := newTestServer(t)

	// Without token → 403
	resp := get(t, ts, "/api/anything", nil)
	resp.Body.Close()
	if resp.StatusCode != http.StatusForbidden {
		t.Errorf("no token: status = %d, want 403", resp.StatusCode)
	}

	// With wrong token → 403
	resp = get(t, ts, "/api/anything", map[string]string{"X-TTS-Token": "wrong"})
	resp.Body.Close()
	if resp.StatusCode != http.StatusForbidden {
		t.Errorf("wrong token: status = %d, want 403", resp.StatusCode)
	}

	// With correct token → not 403 (404 because route doesn't exist)
	resp = get(t, ts, "/api/anything", map[string]string{"X-TTS-Token": srv.Token()})
	resp.Body.Close()
	if resp.StatusCode == http.StatusForbidden {
		t.Error("correct token: got 403, want any other status")
	}
}

func TestHostRejection(t *testing.T) {
	_, ts := newTestServer(t)

	req, _ := http.NewRequest("GET", ts.URL+"/api/health", nil)
	req.Host = "evil.com:1234"
	resp, err := ts.Client().Do(req)
	if err != nil {
		t.Fatalf("Do: %v", err)
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusBadRequest {
		t.Errorf("bad host: status = %d, want 400", resp.StatusCode)
	}
}

func TestOriginRejection(t *testing.T) {
	_, ts := newTestServer(t)

	resp := get(t, ts, "/api/health", map[string]string{
		"Origin": "http://evil.com",
	})
	resp.Body.Close()
	if resp.StatusCode != http.StatusForbidden {
		t.Errorf("bad origin: status = %d, want 403", resp.StatusCode)
	}
}

func TestOriginSameHost_Allowed(t *testing.T) {
	_, ts := newTestServer(t)

	// Extract port from ts.URL
	host := strings.TrimPrefix(ts.URL, "http://")
	origin := "http://" + host

	resp := get(t, ts, "/api/health", map[string]string{
		"Origin": origin,
	})
	resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Errorf("same-origin: status = %d, want 200", resp.StatusCode)
	}
}

func TestSSE(t *testing.T) {
	events := make(chan string, 2)
	events <- "hello"
	events <- "world"
	close(events)

	w := httptest.NewRecorder()
	r, _ := http.NewRequest("GET", "/", nil)
	server.SSE(w, r, events)

	body := w.Body.String()
	if !strings.Contains(body, "data: hello") {
		t.Errorf("SSE output missing 'data: hello': %q", body)
	}
	if !strings.Contains(body, "data: world") {
		t.Errorf("SSE output missing 'data: world': %q", body)
	}
}

func TestCookieAuth(t *testing.T) {
	srv, ts := newTestServer(t)

	// Register a guarded route to test against.
	srv.Handle("GET /api/cookietest", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))

	req, _ := http.NewRequest("GET", ts.URL+"/api/cookietest", nil)
	req.AddCookie(&http.Cookie{Name: tokenCookie(ts), Value: srv.Token()})
	resp, err := ts.Client().Do(req)
	if err != nil {
		t.Fatalf("Do: %v", err)
	}
	resp.Body.Close()
	if resp.StatusCode == http.StatusForbidden {
		t.Errorf("cookie auth: got 403, want any non-403")
	}
}

func TestNoCookieNoHeader(t *testing.T) {
	_, ts := newTestServer(t)
	resp := get(t, ts, "/api/anything", nil)
	resp.Body.Close()
	if resp.StatusCode != http.StatusForbidden {
		t.Errorf("no auth: status = %d, want 403", resp.StatusCode)
	}
}

func TestCookieAuthForeignOriginBlocked(t *testing.T) {
	srv, ts := newTestServer(t)
	srv.Handle("GET /api/cookietest2", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))

	req, _ := http.NewRequest("GET", ts.URL+"/api/cookietest2", nil)
	req.AddCookie(&http.Cookie{Name: tokenCookie(ts), Value: srv.Token()})
	req.Header.Set("Origin", "http://evil.com")
	resp, err := ts.Client().Do(req)
	if err != nil {
		t.Fatalf("Do: %v", err)
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusForbidden {
		t.Errorf("foreign origin + valid cookie: status = %d, want 403", resp.StatusCode)
	}
}

func TestSSEWithCookieAuth(t *testing.T) {
	srv, ts := newTestServer(t)

	srv.Handle("GET /api/ssetest", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ch := make(chan string)
		close(ch)
		server.SSE(w, r, ch)
	}))

	// With cookie → 200 + SSE content-type
	req, _ := http.NewRequest("GET", ts.URL+"/api/ssetest", nil)
	req.AddCookie(&http.Cookie{Name: tokenCookie(ts), Value: srv.Token()})
	resp, err := ts.Client().Do(req)
	if err != nil {
		t.Fatalf("Do (with cookie): %v", err)
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Errorf("SSE with cookie: status = %d, want 200", resp.StatusCode)
	}

	// Without auth → 403
	resp2 := get(t, ts, "/api/ssetest", nil)
	resp2.Body.Close()
	if resp2.StatusCode != http.StatusForbidden {
		t.Errorf("SSE no auth: status = %d, want 403", resp2.StatusCode)
	}
}

func TestFileServeWithCookieAuth(t *testing.T) {
	srv, ts := newTestServer(t)

	srv.Handle("GET /api/filetest", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/plain")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("file content"))
	}))

	// With cookie → 200
	req, _ := http.NewRequest("GET", ts.URL+"/api/filetest", nil)
	req.AddCookie(&http.Cookie{Name: tokenCookie(ts), Value: srv.Token()})
	resp, err := ts.Client().Do(req)
	if err != nil {
		t.Fatalf("Do (with cookie): %v", err)
	}
	resp.Body.Close()
	if resp.StatusCode == http.StatusForbidden {
		t.Errorf("file with cookie: got 403, want non-403")
	}

	// Without auth → 403
	resp2 := get(t, ts, "/api/filetest", nil)
	resp2.Body.Close()
	if resp2.StatusCode != http.StatusForbidden {
		t.Errorf("file no auth: status = %d, want 403", resp2.StatusCode)
	}
}

func TestCookieAuthForeignOrigin(t *testing.T) {
	srv, ts := newTestServer(t)

	req, _ := http.NewRequest("GET", ts.URL+"/api/anything", nil)
	req.AddCookie(&http.Cookie{Name: tokenCookie(ts), Value: srv.Token()})
	req.Header.Set("Origin", "http://evil.com")
	resp, err := ts.Client().Do(req)
	if err != nil {
		t.Fatalf("Do: %v", err)
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusForbidden {
		t.Errorf("foreign origin with valid cookie: status = %d, want 403", resp.StatusCode)
	}
}

// The cookie is the token, scoped to this server's port, and not readable by scripts.
func TestPageSetsCookie(t *testing.T) {
	srv, ts := newTestServer(t)
	resp := get(t, ts, "/", nil)
	defer resp.Body.Close()
	var found bool
	for _, c := range resp.Cookies() {
		if c.Name == tokenCookie(ts) && c.Value == srv.Token() && c.HttpOnly && c.SameSite == http.SameSiteStrictMode {
			found = true
		}
	}
	if !found {
		t.Error("a page did not set the tts-token cookie")
	}
}

// tokenCookie is the token cookie's name for the test server's port.
func tokenCookie(ts *httptest.Server) string {
	return "tts-token-" + strings.TrimPrefix(ts.URL[strings.LastIndex(ts.URL, ":"):], ":")
}

// Two launchers on one host share a browser cookie jar (cookies ignore ports).
// Opening the second must not break the first one's cookie-authenticated calls,
// such as step streams (R2-7).
func TestTwoLaunchersKeepTheirOwnCookie(t *testing.T) {
	srvA, tsA := newTestServer(t)
	srvB, tsB := newTestServer(t)
	for _, srv := range []*server.Server{srvA, srvB} {
		srv.Handle("GET /api/cookietest", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.WriteHeader(http.StatusOK)
		}))
	}
	jar, err := cookiejar.New(nil)
	if err != nil {
		t.Fatal(err)
	}
	c := &http.Client{Jar: jar}
	for _, u := range []string{tsA.URL + "/", tsB.URL + "/"} {
		resp, err := c.Get(u)
		if err != nil {
			t.Fatal(err)
		}
		resp.Body.Close()
	}
	for name, u := range map[string]string{"first": tsA.URL, "second": tsB.URL} {
		resp, err := c.Get(u + "/api/cookietest")
		if err != nil {
			t.Fatal(err)
		}
		resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			t.Errorf("%s launcher: cookie call got %d after both pages were opened", name, resp.StatusCode)
		}
	}
}

// Close ends open connections, not just the listener: a page holding a
// kept-alive connection must not keep talking to a server that was replaced.
func TestClose_DropsKeptAliveConnections(t *testing.T) {
	srv, err := server.New(0)
	if err != nil {
		t.Fatal(err)
	}
	ln, err := srv.Listen()
	if err != nil {
		t.Fatal(err)
	}
	// Read the address before Serve starts: Serve records the port too (-race).
	// Host must be the server's own: Addr() is 127.0.0.1:<port>.
	url := "http://" + srv.Addr() + "/api/health"
	go func() { _ = srv.Serve(ln) }()
	client := &http.Client{}
	resp, err := client.Get(url)
	if err != nil {
		t.Fatal(err)
	}
	io.Copy(io.Discard, resp.Body)
	resp.Body.Close()
	if err := srv.Close(); err != nil {
		t.Fatal(err)
	}
	if resp, err := client.Get(url); err == nil {
		resp.Body.Close()
		t.Fatal("the old server still answered on a kept-alive connection")
	}
	if err := srv.Close(); err != nil {
		t.Fatalf("second Close: %v", err)
	}
}
