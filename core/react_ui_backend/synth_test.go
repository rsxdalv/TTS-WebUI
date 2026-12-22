package react_ui_backend

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func synthDo(h http.Handler, r *http.Request) *httptest.ResponseRecorder {
	mux := http.NewServeMux()
	for _, p := range []string{"GET /api/synth/soundfonts", "GET /api/synth/soundfonts/{name}",
		"POST /api/synth/soundfonts/default", "POST /api/synth/export"} {
		mux.Handle(p, h)
	}
	w := httptest.NewRecorder()
	mux.ServeHTTP(w, r)
	return w
}

func TestSynthSoundfontDownload(t *testing.T) {
	body := []byte("RIFF....sfbk pretend")
	sum := sha256.Sum256(body)
	served := body
	origin := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write(served) }))
	defer origin.Close()
	root := t.TempDir()
	h := newSynthRoutes(root, soundfontSource{Name: "a.sf2", URL: origin.URL, SHA256: hex.EncodeToString(sum[:]), Size: int64(len(body))}, origin.Client())
	post := func() *httptest.ResponseRecorder {
		return synthDo(h, httptest.NewRequest("POST", "/api/synth/soundfonts/default", nil))
	}

	served = []byte(strings.Repeat("x", len(body))) // right length, wrong content
	if w := post(); w.Code != http.StatusBadGateway {
		t.Fatalf("a wrong file: %d %s", w.Code, w.Body)
	}
	if left, _ := os.ReadDir(filepath.Join(root, "data", "soundfonts")); len(left) != 0 {
		t.Fatalf("a wrong file was left behind: %v", left)
	}
	served = body
	if w := post(); w.Code != http.StatusOK {
		t.Fatalf("download: %d %s", w.Code, w.Body)
	}
	if w := synthDo(h, httptest.NewRequest("GET", "/api/synth/soundfonts", nil)); !strings.Contains(w.Body.String(), `"installed":true`) {
		t.Fatalf("list: %s", w.Body)
	}
	if w := synthDo(h, httptest.NewRequest("GET", "/api/synth/soundfonts/a.sf2", nil)); w.Code != 200 || !bytes.Equal(w.Body.Bytes(), body) {
		t.Fatalf("file: %d", w.Code)
	}
	for _, name := range []string{"a.txt", "..%2Fa.sf2", ".hidden.sf2", "..%5Ca.sf2"} {
		if w := synthDo(h, httptest.NewRequest("GET", "/api/synth/soundfonts/"+name, nil)); w.Code != http.StatusBadRequest {
			t.Errorf("%s: %d", name, w.Code)
		}
	}
}

func TestSynthExport(t *testing.T) {
	root := t.TempDir()
	h := newSynthRoutes(root, generalUserGS, nil)
	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	_ = mw.WriteField("meta", `{"name":"C4 E4","duration":1,"sampleRate":44100,"params":{"engine":"tonejs"}}`)
	f, _ := mw.CreateFormFile("file", "x.wav")
	_, _ = f.Write([]byte("RIFF0000WAVEdata"))
	_ = mw.Close()
	r := httptest.NewRequest("POST", "/api/synth/export", &body)
	r.Header.Set("Content-Type", mw.FormDataContentType())
	w := synthDo(h, r)
	var saved struct{ Dir string }
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &saved) != nil || !strings.Contains(saved.Dir, "__synth__C4_E4") {
		t.Fatalf("export: %d %s", w.Code, w.Body)
	}
	raw, err := os.ReadFile(filepath.Join(h.outputs, saved.Dir, saved.Dir+".json"))
	if err != nil {
		t.Fatal(err)
	}
	var meta struct {
		Model  string `json:"model_name"`
		Params struct{ Engine string }
	}
	if json.Unmarshal(raw, &meta) != nil || meta.Model != "synth" || meta.Params.Engine != "tonejs" {
		t.Fatalf("metadata: %s", raw)
	}
}
