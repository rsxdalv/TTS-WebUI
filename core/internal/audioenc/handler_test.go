package audioenc

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func post(t *testing.T, h http.Handler, query, token string, body []byte) *httptest.ResponseRecorder {
	t.Helper()
	r := httptest.NewRequest(http.MethodPost, Prefix+"encode"+query, bytes.NewReader(body))
	r.RemoteAddr = "127.0.0.1:50000"
	if token != "" {
		r.Header.Set(TokenHeader, token)
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

func TestHandlerEncodes(t *testing.T) {
	h := Handler("secret", nil)
	wav, err := Encode(WAV, Audio{Rate: 48000, Channels: 1, Samples: noise(4800, 3)})
	if err != nil {
		t.Fatal(err)
	}
	for format, magic := range map[string]string{"flac": "fLaC", "opus": "OggS", "wav": "RIFF"} {
		w := post(t, h, "?format="+format, "secret", wav)
		if w.Code != 200 || !bytes.HasPrefix(w.Body.Bytes(), []byte(magic)) {
			t.Fatalf("%s: %d %q", format, w.Code, w.Body.Bytes()[:min(8, w.Body.Len())])
		}
		if ct, _ := ParseFormat(format); w.Header().Get("Content-Type") != ct.ContentType() {
			t.Fatalf("%s: content type %q", format, w.Header().Get("Content-Type"))
		}
	}
	// pcm is OpenAI's: 24 kHz, so 4800 samples at 48 kHz become 2400 (4800 bytes).
	if w := post(t, h, "?format=pcm", "secret", wav); w.Code != 200 || w.Body.Len() != 4800 {
		t.Fatalf("pcm: %d, %d bytes", w.Code, w.Body.Len())
	}
}

func TestHandlerRefuses(t *testing.T) {
	h := Handler("secret", nil)
	wav, _ := Encode(WAV, Audio{Rate: 24000, Channels: 1, Samples: noise(100, 4)})
	for name, tc := range map[string]struct {
		query, token string
		body         []byte
		want         int
	}{
		"no token":     {"?format=flac", "", wav, 403},
		"wrong token":  {"?format=flac", "nope", wav, 403},
		"mp3":          {"?format=mp3", "secret", wav, 422},
		"unknown":      {"?format=ogg", "secret", wav, 400},
		"not a wav":    {"?format=flac", "secret", []byte("hello"), 400},
		"extra param":  {"?format=flac&x=1", "secret", wav, 400},
		"missing type": {"", "secret", wav, 400},
	} {
		w := post(t, h, tc.query, tc.token, tc.body)
		if w.Code != tc.want {
			t.Errorf("%s: %d, want %d (%s)", name, w.Code, tc.want, w.Body.String())
		}
		var e map[string]string
		if tc.want != 200 && json.Unmarshal(w.Body.Bytes(), &e) != nil {
			t.Errorf("%s: the answer is not JSON: %q", name, w.Body.String())
		}
	}
	// Not from loopback, even with the token.
	r := httptest.NewRequest(http.MethodPost, Prefix+"encode?format=flac", bytes.NewReader(wav))
	r.RemoteAddr = "203.0.113.9:1"
	r.Header.Set(TokenHeader, "secret")
	if w := httptest.NewRecorder(); func() int { h.ServeHTTP(w, r); return w.Code }() != 403 {
		t.Error("a non-loopback peer was served")
	}
}
