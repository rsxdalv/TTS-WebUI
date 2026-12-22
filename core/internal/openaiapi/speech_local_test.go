package openaiapi

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

var errBadVoice = errors.New("voice must be 0 to 1")

type fakeSpeaker struct{ voice string }

func (f *fakeSpeaker) Models(context.Context) []string         { return []string{"onnx:kokoro"} }
func (f *fakeSpeaker) Voices(context.Context, string) []string { return []string{"0", "1"} }
func (f *fakeSpeaker) Refused(err error) bool                  { return errors.Is(err, errBadVoice) }
func (f *fakeSpeaker) Speak(_ context.Context, _, _, voice string, _ float64) ([]byte, error) {
	f.voice = voice
	if voice == "9" {
		return nil, errBadVoice
	}
	return []byte("RIFFxxxxWAVE"), nil
}

func TestLocalSpeech(t *testing.T) {
	f := &fakeSpeaker{}
	h := New(Options{Speaker: f, Lookup: func(string) string { return "" }}).handler()
	ask := func(method, path, body string) (int, string) {
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest(method, path, strings.NewReader(body)))
		b, _ := io.ReadAll(w.Result().Body)
		return w.Code, string(b)
	}
	code, body := ask(http.MethodPost, "/v1/audio/speech", `{"model":"onnx:kokoro","input":"hi","voice":"1"}`)
	if code != http.StatusOK || body != "RIFFxxxxWAVE" || f.voice != "1" {
		t.Fatalf("speech: %d %q voice %q", code, body, f.voice)
	}
	if code, body = ask(http.MethodPost, "/v1/audio/speech", `{"model":"onnx:kokoro","input":"hi","voice":"9"}`); code != http.StatusBadRequest || !strings.Contains(body, "voice must be") {
		t.Errorf("a refusal: %d %s", code, body)
	}
	if code, _ = ask(http.MethodPost, "/v1/audio/speech", `{"model":"nope","input":"hi"}`); code != http.StatusNotFound {
		t.Errorf("an unknown model: %d", code)
	}
	if _, body = ask(http.MethodGet, "/v1/models", ""); !strings.Contains(body, "onnx:kokoro") {
		t.Errorf("not listed: %s", body)
	}
	if _, body = ask(http.MethodGet, "/v1/audio/voices/onnx:kokoro", ""); !strings.Contains(body, `"id":"1"`) {
		t.Errorf("voices: %s", body)
	}
}
