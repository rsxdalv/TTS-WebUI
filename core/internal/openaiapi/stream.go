package openaiapi

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"strings"
)

// A streamed answer ("stream": true) is looked at before its status is sent: once
// 200 and headers are out, a failure can only cut the connection.

const maxEngineError = 64 << 10

// streamFailure is a stream that failed before it had any audio. The engine
// answered, so its registration stays.
type streamFailure struct{ reason string }

func (e *streamFailure) Error() string { return e.reason }

// awaitAudio is the ReverseProxy's ModifyResponse for a stream: it holds the
// answer until the first audio, and no longer, so a stream is not buffered. An
// engine's 5xx, and a 200 that ends or breaks without audio, become a
// streamFailure; anything else (a refusal such as 422) is passed on as it came.
func awaitAudio(resp *http.Response) error {
	if resp.StatusCode >= 500 {
		return &streamFailure{engineMessage(resp)}
	}
	if resp.StatusCode != http.StatusOK {
		return nil
	}
	buf := make([]byte, 32<<10)
	n := 0
	var err error
	for err == nil && (n == 0 || bareWAVHeader(buf[:n])) {
		var m int
		m, err = resp.Body.Read(buf[n:])
		n += m
	}
	if n == 0 || bareWAVHeader(buf[:n]) {
		reason := "the stream ended with no audio; the engine's log has the cause"
		if err != io.EOF {
			reason = "the stream broke with no audio (" + err.Error() + "); the engine's log has the cause"
		}
		return &streamFailure{reason}
	}
	rest := io.Reader(resp.Body)
	if err != nil {
		rest = errReader{err} // the cut has to reach the client too
	}
	resp.Body = struct {
		io.Reader
		io.Closer
	}{io.MultiReader(bytes.NewReader(buf[:n]), rest), resp.Body}
	return nil
}

type errReader struct{ err error }

func (r errReader) Read([]byte) (int, error) { return 0, r.err }

// bareWAVHeader says whether b is a 44-byte WAV header with no samples after it,
// which is how the harness's wav_stream starts.
func bareWAVHeader(b []byte) bool {
	return len(b) == 44 && string(b[:4]) == "RIFF" && string(b[8:16]) == "WAVEfmt " && string(b[36:40]) == "data"
}

// engineMessage is the message of an engine's error answer: the harness's
// {"detail": "..."}, OpenAI's {"error": {"message": "..."}}, or the text.
func engineMessage(resp *http.Response) string {
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, maxEngineError))
	var doc struct {
		Detail any `json:"detail"`
		Error  struct {
			Message string `json:"message"`
		} `json:"error"`
	}
	if json.Unmarshal(raw, &doc) == nil {
		if s, ok := doc.Detail.(string); ok && s != "" {
			return s
		}
		if doc.Error.Message != "" {
			return doc.Error.Message
		}
	}
	if s := strings.TrimSpace(string(raw)); s != "" {
		return s
	}
	return resp.Status
}
