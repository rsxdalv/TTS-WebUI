package react_ui_backend

import (
	"io"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/audiocpp"
)

// POST process is relayed to the control API with a body limit that holds a song (a speech
// request only 8 MiB): a 12 MiB body reaches the control API, which answers for the model it
// does not know; one over 80 MiB is refused at the door; a form post is refused like speech.
func TestAudioCppProcessRouteTakesASongSizedBody(t *testing.T) {
	root := exportFixture(t)
	pr, _ := paths.New(root)
	ctl := httptest.NewServer(audiocpp.NewHandler(pr, fakeToken, nil))
	t.Cleanup(ctl.Close)
	core := &Core{}
	core.Set(ctl.URL, fakeToken)
	h, err := NewHandler(Config{Root: root, Port: testPort, Routes: routes(t, "core-audiocpp"), Core: core})
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)
	post := func(body string, hdr map[string]string) (int, string) {
		t.Helper()
		r := request(t, "POST", srv.URL+"/api/go-data/audiocpp/process", strings.NewReader(body), hdr)
		b, _ := io.ReadAll(r.Body)
		r.Body.Close()
		return r.StatusCode, string(b)
	}
	big := `{"model":"no-such-model","audio":"` + strings.Repeat("A", 12<<20) + `"}`
	if code, b := post(big, jsonHdr); code != 502 || !strings.Contains(b, "not an audio.cpp model") {
		t.Errorf("12 MiB: %d %.200s", code, b)
	}
	huge := `{"model":"x","audio":"` + strings.Repeat("A", 81<<20) + `"}`
	if code, _ := post(huge, jsonHdr); code != 413 {
		t.Errorf("81 MiB: %d, want 413", code)
	}
	if code, _ := post(`model=x`, map[string]string{"Content-Type": "application/x-www-form-urlencoded"}); code != 415 {
		t.Errorf("form post: %d, want 415", code)
	}
	// A request the platform can refuse before it starts anything is 400 through the relay too.
	if code, b := post(`{"model":"pocket-tts-en","audio":"*not base64*"}`, jsonHdr); code != 400 || !strings.Contains(b, "audio is not base64") {
		t.Errorf("bad audio: %d %s", code, b)
	}
}
