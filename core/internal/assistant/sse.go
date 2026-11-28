package assistant

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"unicode"
)

// readSSE reads a text/event-stream and calls fn with the event name (may be
// empty) and the data of every event, until the stream ends or fn fails.
func readSSE(r io.Reader, fn func(event, data string) error) error {
	sc := bufio.NewScanner(r)
	sc.Buffer(make([]byte, 0, 64<<10), 8<<20)
	var event string
	var data []string
	flush := func() error {
		e, d := event, strings.Join(data, "\n")
		has := len(data) > 0
		event, data = "", nil
		if !has {
			return nil
		}
		return fn(e, d)
	}
	for sc.Scan() {
		line := sc.Text()
		switch {
		case line == "":
			if err := flush(); err != nil {
				return err
			}
		case strings.HasPrefix(line, ":"):
			// a comment / keep-alive
		case strings.HasPrefix(line, "event:"):
			event = strings.TrimSpace(strings.TrimPrefix(line, "event:"))
		case strings.HasPrefix(line, "data:"):
			data = append(data, strings.TrimPrefix(strings.TrimPrefix(line, "data:"), " "))
		}
	}
	if err := sc.Err(); err != nil {
		return err
	}
	return flush()
}

// httpError turns a non-2xx answer of an LLM API into a short error. It names
// the status and the API's own message, never a header (a key lives in one).
func httpError(name string, resp *http.Response) error {
	body, _ := io.ReadAll(io.LimitReader(resp.Body, 4<<10))
	msg := apiMessage(body)
	switch resp.StatusCode {
	case http.StatusUnauthorized, http.StatusForbidden:
		return fmt.Errorf("%s refused the API key (%d)%s", name, resp.StatusCode, suffix(msg))
	case http.StatusTooManyRequests:
		return fmt.Errorf("%s rate limit or quota reached (429)%s", name, suffix(msg))
	}
	return fmt.Errorf("%s answered %d%s", name, resp.StatusCode, suffix(msg))
}

func suffix(msg string) string {
	if msg == "" {
		return ""
	}
	return ": " + msg
}

// apiMessage digs the message out of {"error":{"message":..}} or {"error":".."},
// else returns a printable excerpt of the body.
func apiMessage(body []byte) string {
	var v struct {
		Error json.RawMessage `json:"error"`
	}
	if json.Unmarshal(body, &v) == nil && len(v.Error) > 0 {
		var obj struct {
			Message string `json:"message"`
		}
		if json.Unmarshal(v.Error, &obj) == nil && obj.Message != "" {
			return clean(obj.Message)
		}
		var s string
		if json.Unmarshal(v.Error, &s) == nil && s != "" {
			return clean(s)
		}
	}
	return clean(string(body))
}

func clean(s string) string {
	s = strings.Map(func(r rune) rune {
		if unicode.IsControl(r) {
			return ' '
		}
		return r
	}, s)
	s = strings.Join(strings.Fields(s), " ")
	if len(s) > 300 {
		s = s[:300] + "..."
	}
	return s
}

var errEmptyKey = errors.New("no API key is set")
