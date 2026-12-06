package react_ui_backend

import (
	"bytes"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// dawForm builds a multipart body from (name, filename, content) entries; an
// empty filename makes a plain field.
func dawForm(t *testing.T, entries ...[3]string) (*bytes.Buffer, map[string]string) {
	t.Helper()
	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)
	for _, e := range entries {
		var err error
		var w interface{ Write([]byte) (int, error) }
		if e[1] == "" {
			w, err = mw.CreateFormField(e[0])
		} else {
			w, err = mw.CreateFormFile(e[0], e[1])
		}
		if err != nil {
			t.Fatal(err)
		}
		_, _ = w.Write([]byte(e[2]))
	}
	if err := mw.Close(); err != nil {
		t.Fatal(err)
	}
	return &buf, map[string]string{"Content-Type": mw.FormDataContentType()}
}

func dawServer(t *testing.T) (front, root string) {
	t.Helper()
	root = exportFixture(t)
	h, err := NewHandler(Config{Root: root, Port: testPort, Routes: routes(t, "daw")})
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)
	return srv.URL, root
}

func TestDawProjectAudioRoundTrip(t *testing.T) {
	front, _ := dawServer(t)
	wav := "RIFF0000WAVEfmt " + strings.Repeat("x", 200)

	// An empty list is [], not null.
	if body := readAll(t, request(t, "GET", front+"/api/daw/projects", nil, nil)); !strings.Contains(body, `"projects":[]`) {
		t.Fatalf("empty list: %s", body)
	}

	form, hdr := dawForm(t, [3]string{"file", "take one.wav", wav})
	resp := request(t, "POST", front+"/api/daw/projects/demo-1/audio", form, hdr)
	var saved struct {
		Ref  string `json:"audioRef"`
		Name string `json:"name"`
		Size int64  `json:"size"`
	}
	if resp.StatusCode != 200 {
		t.Fatalf("upload: %d %s", resp.StatusCode, readAll(t, resp))
	}
	if err := json.Unmarshal([]byte(readAll(t, resp)), &saved); err != nil || saved.Ref == "" || saved.Size != int64(len(wav)) {
		t.Fatalf("upload answer: %+v %v", saved, err)
	}

	doc := `{"version":1,"id":"demo-1","name":"Demo","sampleRate":48000,"master":{"volume":1,"effects":[]},` +
		`"tracks":[{"id":"t1","name":"T","volume":1,"pan":0,"muted":false,"soloed":false,"effects":[],` +
		`"clips":[{"id":"c1","audioRef":"` + saved.Ref + `","name":"one","start":0,"offset":0,"duration":2,"gain":1}]}]}`
	resp = request(t, "PUT", front+"/api/daw/projects/demo-1", strings.NewReader(doc), jsonHdr)
	if body := readAll(t, resp); resp.StatusCode != 200 || !strings.Contains(body, `"id":"demo-1"`) || !strings.Contains(body, `"updatedAt"`) {
		t.Fatalf("PUT: %d %s", resp.StatusCode, body)
	}
	if body := readAll(t, request(t, "GET", front+"/api/daw/projects/demo-1", nil, nil)); !strings.Contains(body, saved.Ref) {
		t.Fatalf("GET: %s", body)
	}
	if body := readAll(t, request(t, "GET", front+"/api/daw/projects", nil, nil)); !strings.Contains(body, `"id":"demo-1"`) {
		t.Fatalf("list: %s", body)
	}

	// The file comes back whole, and a byte range gives 206.
	audio := front + "/api/daw/projects/demo-1/audio/" + saved.Ref
	if body := readAll(t, request(t, "GET", audio, nil, nil)); body != wav {
		t.Fatalf("audio: %q", body)
	}
	resp = request(t, "GET", audio, nil, map[string]string{"Range": "bytes=4-7"})
	if body := readAll(t, resp); resp.StatusCode != http.StatusPartialContent || body != wav[4:8] {
		t.Fatalf("range: %d %q", resp.StatusCode, body)
	}

	if resp := request(t, "DELETE", front+"/api/daw/projects/demo-1", nil, nil); resp.StatusCode != 200 {
		t.Fatalf("DELETE: %d %s", resp.StatusCode, readAll(t, resp))
	}
	if resp := request(t, "GET", front+"/api/daw/projects/demo-1", nil, nil); resp.StatusCode != 404 {
		t.Fatalf("GET after delete: %d", resp.StatusCode)
	}
	if resp := request(t, "GET", audio, nil, nil); resp.StatusCode != 404 {
		t.Fatalf("audio after delete: %d", resp.StatusCode)
	}
}

func TestDawRefusals(t *testing.T) {
	front, root := dawServer(t)
	form := func(entries ...[3]string) (*bytes.Buffer, map[string]string) { return dawForm(t, entries...) }

	for _, c := range []struct {
		name, method, path string
		want               int
		body               func() (*bytes.Buffer, map[string]string)
	}{
		{"bad id on GET", "GET", "/api/daw/projects/Bad_ID", 400, nil},
		{"bad id on DELETE", "DELETE", "/api/daw/projects/-x", 400, nil},
		{"unknown project", "GET", "/api/daw/projects/nope", 404, nil},
		{"delete unknown", "DELETE", "/api/daw/projects/nope", 404, nil},
		{"bad ref", "GET", "/api/daw/projects/demo/audio/not-a-ref.wav", 400, nil},
		{"unknown ref", "GET", "/api/daw/projects/demo/audio/0123abcd-x.wav", 404, nil},
		{"upload without a body type", "POST", "/api/daw/projects/demo/audio", 415, nil},
		{"upload of a type not allowed", "POST", "/api/daw/projects/demo/audio", 400,
			func() (*bytes.Buffer, map[string]string) { return form([3]string{"file", "a.exe", "MZ"}) }},
		{"upload without a file", "POST", "/api/daw/projects/demo/audio", 400,
			func() (*bytes.Buffer, map[string]string) { return form([3]string{"other", "", "x"}) }},
		{"upload to a bad id", "POST", "/api/daw/projects/Bad/audio", 400,
			func() (*bytes.Buffer, map[string]string) { return form([3]string{"file", "a.wav", "x"}) }},
		{"export without a body type", "POST", "/api/daw/export", 415, nil},
		{"export without meta", "POST", "/api/daw/export", 400,
			func() (*bytes.Buffer, map[string]string) { return form([3]string{"file", "mix.wav", "RIFF"}) }},
		{"export without a file", "POST", "/api/daw/export", 400,
			func() (*bytes.Buffer, map[string]string) { return form([3]string{"meta", "", `{"name":"x"}`}) }},
		{"export with meta that is not JSON", "POST", "/api/daw/export", 400,
			func() (*bytes.Buffer, map[string]string) {
				return form([3]string{"meta", "", `nope`}, [3]string{"file", "mix.wav", "RIFF"})
			}},
		{"export with a bad project id", "POST", "/api/daw/export", 400,
			func() (*bytes.Buffer, map[string]string) {
				return form([3]string{"meta", "", `{"name":"x","projectId":"../x"}`}, [3]string{"file", "mix.wav", "RIFF"})
			}},
	} {
		var body *bytes.Buffer
		var hdr map[string]string
		if c.body != nil {
			body, hdr = c.body()
		}
		var resp *http.Response
		if body != nil {
			resp = request(t, c.method, front+c.path, body, hdr)
		} else {
			resp = request(t, c.method, front+c.path, nil, nil)
		}
		if text := readAll(t, resp); resp.StatusCode != c.want || !strings.Contains(text, `"error"`) {
			t.Errorf("%s: got %d %s, want %d with an error", c.name, resp.StatusCode, text, c.want)
		}
	}

	// A project document must be sent as JSON.
	if resp := request(t, "PUT", front+"/api/daw/projects/demo", strings.NewReader("{}"), map[string]string{"Content-Type": "text/plain"}); resp.StatusCode != 415 {
		t.Errorf("PUT as text: %d", resp.StatusCode)
	}
	// Nothing of the refused requests reached the disk.
	if entries, _ := os.ReadDir(filepath.Join(root, "outputs")); len(entries) != 0 {
		t.Errorf("outputs holds %d entries after refused exports", len(entries))
	}
}

func TestDawExportInEitherOrder(t *testing.T) {
	front, root := dawServer(t)
	meta := `{"name":"My Song","projectId":"demo-1","duration":2.5,"sampleRate":48000}`
	wav := "RIFF0000WAVEfmt " + strings.Repeat("y", 100)

	for name, entries := range map[string][][3]string{
		"meta first": {{"meta", "", meta}, {"file", "mix.wav", wav}},
		"file first": {{"file", "mix.wav", wav}, {"meta", "", meta}},
	} {
		form, hdr := dawForm(t, entries...)
		resp := request(t, "POST", front+"/api/daw/export", form, hdr)
		var out struct {
			Dir string `json:"dir"`
		}
		body := readAll(t, resp)
		if resp.StatusCode != 200 || json.Unmarshal([]byte(body), &out) != nil || !strings.Contains(out.Dir, "__daw__") {
			t.Fatalf("%s: %d %s", name, resp.StatusCode, body)
		}
		got, err := os.ReadFile(filepath.Join(root, "outputs", out.Dir, out.Dir+".wav"))
		if err != nil || string(got) != wav {
			t.Fatalf("%s: the wav in History: %v %q", name, err, got)
		}
		js, err := os.ReadFile(filepath.Join(root, "outputs", out.Dir, out.Dir+".json"))
		if err != nil || !strings.Contains(string(js), `"My Song"`) || !strings.Contains(string(js), `"date"`) {
			t.Fatalf("%s: the json in History: %v %s", name, err, js)
		}
	}
}
