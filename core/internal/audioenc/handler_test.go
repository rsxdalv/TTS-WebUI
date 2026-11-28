package audioenc

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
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
	h := Handler(Options{Token: "secret"})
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
	h := Handler(Options{Token: "secret"})
	wav, _ := Encode(WAV, Audio{Rate: 24000, Channels: 1, Samples: noise(100, 4)})
	for name, tc := range map[string]struct {
		query, token string
		body         []byte
		want         int
	}{
		"no token":       {"?format=flac", "", wav, 403},
		"wrong token":    {"?format=flac", "nope", wav, 403},
		"mp3, no ffmpeg": {"?format=mp3", "secret", wav, 422},
		"aac, no ffmpeg": {"?format=aac", "secret", wav, 422},
		"mp3, not a wav": {"?format=mp3", "secret", []byte("hello"), 400},
		"unknown":        {"?format=ogg", "secret", wav, 400},
		"not a wav":      {"?format=flac", "secret", []byte("hello"), 400},
		"extra param":    {"?format=flac&x=1", "secret", wav, 400},
		"missing type":   {"", "secret", wav, 400},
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

func TestHandlerFFmpegFormats(t *testing.T) {
	wav, _ := Encode(WAV, Audio{Rate: 24000, Channels: 1, Samples: tone(24000, 1, 24000, 440)})

	// An ffmpeg that cannot start is a 500; none at all is a 422.
	broken := Handler(Options{Token: "secret", FFmpeg: func() string { return filepath.Join(t.TempDir(), "no-such-ffmpeg") }})
	if w := post(t, broken, "?format=mp3", "secret", wav); w.Code != 500 {
		t.Errorf("a broken ffmpeg: %d, want 500", w.Code)
	}

	// The real thing, when the machine has one (TTS_TEST_FFMPEG, or on PATH).
	exe := os.Getenv("TTS_TEST_FFMPEG")
	if exe == "" {
		exe = FindFFmpeg(t.TempDir())
	}
	if exe == "" {
		t.Skip("no ffmpeg on this machine")
	}
	h := Handler(Options{Token: "secret", FFmpeg: func() string { return exe }})
	for format, ok := range map[string]func(b []byte) bool{
		"mp3": func(b []byte) bool { return bytes.HasPrefix(b, []byte("ID3")) || (b[0] == 0xFF && b[1]&0xE0 == 0xE0) },
		"aac": func(b []byte) bool { return b[0] == 0xFF && b[1]&0xF0 == 0xF0 }, // ADTS sync word
	} {
		w := post(t, h, "?format="+format, "secret", wav)
		if w.Code != 200 || w.Body.Len() < 1000 || !ok(w.Body.Bytes()) {
			t.Fatalf("%s: %d, %d bytes, starts %x (%s)", format, w.Code, w.Body.Len(), w.Body.Bytes()[:min(4, w.Body.Len())], w.Body.String()[:min(200, w.Body.Len())])
		}
		if ct, _ := ParseFormat(format); w.Header().Get("Content-Type") != ct.ContentType() {
			t.Errorf("%s: content type %q", format, w.Header().Get("Content-Type"))
		}
	}
}
