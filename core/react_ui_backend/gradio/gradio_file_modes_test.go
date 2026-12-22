package gradio

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestParseFileMode(t *testing.T) {
	for in, want := range map[string]string{"": "disk", " Proxy ": "proxy", "router": "router", "DISK": "disk"} {
		got, err := ParseFileMode(in)
		if err != nil || got != want {
			t.Errorf("ParseFileMode(%q) = %q, %v; want %q", in, got, err, want)
		}
	}
	if _, err := ParseFileMode("fast"); err == nil {
		t.Error("an unknown mode must be an error")
	}
}

func TestFileURLPrefix(t *testing.T) {
	cases := []struct {
		mode, backend, engine, want string
	}{
		{"proxy", "http://127.0.0.1:7770/gradio-legacy/", "", "/api/gradio-file-proxy/"},
		{"router", "http://127.0.0.1:7770/gradio-legacy/", "", "/gradio-legacy/"},
		{"router", "http://127.0.0.1:41000/tts_webui_extension.kokoro/", "tts_webui_extension.kokoro", "/tts_webui_extension.kokoro/"},
		// Root of its own port: a relative URL would reach the React UI.
		{"router", "http://127.0.0.1:7770/", "", "/api/gradio-file-proxy/"},
		// Another machine: only the proxy can reach it.
		{"router", "http://10.0.0.5:7770/gradio-legacy/", "", "/api/gradio-file-proxy/"},
		{"disk", "http://127.0.0.1:7770/gradio-legacy/", "", "/api/gradio-file-proxy/"},
		{"proxy", "http://127.0.0.1:41000/tts_webui_extension.kokoro/", "tts_webui_extension.kokoro", "/api/gradio-file-proxy/engine/tts_webui_extension.kokoro/"},
	}
	for _, c := range cases {
		if got := fileURLPrefix(c.mode, c.backend, c.engine); got != c.want {
			t.Errorf("fileURLPrefix(%q, %q, %q) = %q; want %q", c.mode, c.backend, c.engine, got, c.want)
		}
	}
}

func TestServeFromDisk(t *testing.T) {
	dir := t.TempDir()
	root := filepath.Join(dir, "gradio")
	outside := filepath.Join(dir, "secret")
	for _, d := range []string{root, outside} {
		if err := os.MkdirAll(d, 0o755); err != nil {
			t.Fatal(err)
		}
	}
	wav := filepath.Join(root, "a.wav")
	html := filepath.Join(root, "x.html")
	secret := filepath.Join(outside, "key.txt")
	for p, body := range map[string]string{wav: "RIFFdata", html: "<script>1</script>", secret: "nope"} {
		if err := os.WriteFile(p, []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	realRoot, _ := filepath.EvalSymlinks(root)
	roots := []string{realRoot}

	get := func(tail string, hdr ...string) (*httptest.ResponseRecorder, bool) {
		req := httptest.NewRequest(http.MethodGet, "/", nil)
		for i := 0; i+1 < len(hdr); i += 2 {
			req.Header.Set(hdr[i], hdr[i+1])
		}
		rec := httptest.NewRecorder()
		ok := serveFromDisk(rec, req, tail, roots)
		return rec, ok
	}

	rec, ok := get("gradio_api/file=" + wav)
	if !ok || rec.Body.String() != "RIFFdata" || rec.Header().Get("Content-Type") != "audio/wav" || rec.Header().Get("X-File-Source") != "disk" {
		t.Fatalf("allowed file: ok=%v type=%q body=%q", ok, rec.Header().Get("Content-Type"), rec.Body.String())
	}
	rec, ok = get("gradio_api/file="+wav, "Range", "bytes=0-3")
	if !ok || rec.Code != http.StatusPartialContent || rec.Body.String() != "RIFF" {
		t.Fatalf("range: ok=%v code=%d body=%q", ok, rec.Code, rec.Body.String())
	}
	// A document is never served with a type that runs it.
	rec, ok = get("file=" + html)
	if !ok || rec.Header().Get("Content-Type") != "application/octet-stream" || rec.Header().Get("Content-Security-Policy") != "sandbox" {
		t.Fatalf("html: ok=%v type=%q", ok, rec.Header().Get("Content-Type"))
	}
	for name, tail := range map[string]string{
		"outside the roots": "gradio_api/file=" + secret,
		"dot-dot":           "gradio_api/file=" + filepath.Join(root, "..", "secret", "key.txt"),
		"not a file URL":    "gradio_api/info",
		"relative":          "gradio_api/file=a.wav",
		"missing":           "gradio_api/file=" + filepath.Join(root, "none.wav"),
		"a folder":          "gradio_api/file=" + root,
	} {
		if rec, ok := get(tail); ok || rec.Body.Len() != 0 {
			t.Errorf("%s: served (ok=%v, body %q); it must fall back", name, ok, rec.Body.String())
		}
	}
}

func TestFileModeSetting(t *testing.T) {
	root := t.TempDir()
	cfg := filepath.Join(root, "config.json")
	none := func(string) string { return "" }

	s, err := NewFileModeSetting(root, none)
	if err != nil {
		t.Fatal(err)
	}
	if got := s.Mode(); got != FileModeDisk {
		t.Fatalf("no config.json: %q, want the default, disk", got)
	}

	// config.json is read again when it changes: a saved setting applies at once.
	for _, c := range []struct{ doc, want string }{
		{`{"proxy":{"file_mode":"router"}}`, "router"},
		{`{"proxy":{"file_mode":"proxy","lan":false}}`, "proxy"}, // a longer file with another value
		{`{"proxy":{"file_mode":"warp"}}`, "disk"},               // not valid: the default
		{`{"proxy":{}}`, "disk"},
	} {
		if err := os.WriteFile(cfg, []byte(c.doc), 0o644); err != nil {
			t.Fatal(err)
		}
		if got := s.Mode(); got != c.want {
			t.Errorf("%s: got %q, want %q", c.doc, got, c.want)
		}
	}

	// The environment wins over config.json and locks the setting.
	os.WriteFile(cfg, []byte(`{"proxy":{"file_mode":"router"}}`), 0o644)
	e, err := NewFileModeSetting(root, func(k string) string {
		if k == EnvFileMode {
			return " Proxy "
		}
		return ""
	})
	if err != nil {
		t.Fatal(err)
	}
	if e.Mode() != FileModeProxy || !e.EnvLocked() {
		t.Errorf("env: mode %q locked %v", e.Mode(), e.EnvLocked())
	}
	if _, err := NewFileModeSetting(root, func(string) string { return "warp" }); err == nil {
		t.Error("an unknown value in the environment must be an error")
	}

	var nilSetting *FileModeSetting
	if nilSetting.Mode() != FileModeProxy {
		t.Error("a missing setting is proxy, what tests that build their own Deps get")
	}
}

func TestGradioPrefix(t *testing.T) {
	for in, want := range map[string]string{
		"http://127.0.0.1:7770/gradio-legacy/": "/gradio-legacy",
		"http://127.0.0.1:7770/gradio-legacy":  "/gradio-legacy",
		"http://127.0.0.1:7770/":               "",
		"http://127.0.0.1:7770":                "",
		"":                                     "",
	} {
		if got := gradioPrefix(in); got != want {
			t.Errorf("gradioPrefix(%q) = %q, want %q", in, got, want)
		}
	}
}
