package assistant

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
)

// UIStream writes a run to the browser as the AI SDK "UI message stream"
// (protocol v1: server-sent events of JSON chunks, ended by [DONE]), so the
// chat can later be switched to the AI SDK's own client without a server change.
// It implements Sink. Not safe for concurrent use.
type UIStream struct {
	w       http.ResponseWriter
	flush   func()
	textID  string
	textSeq int
	failed  bool
}

// NewUIStream sets the response headers and sends the start chunk.
func NewUIStream(w http.ResponseWriter) *UIStream {
	h := w.Header()
	h.Set("Content-Type", "text/event-stream")
	h.Set("Cache-Control", "no-cache, no-transform")
	h.Set("X-Accel-Buffering", "no")
	h.Set("x-vercel-ai-ui-message-stream", "v1")
	w.WriteHeader(http.StatusOK)
	s := &UIStream{w: w, flush: func() {}}
	if f, ok := w.(http.Flusher); ok {
		s.flush = f.Flush
	}
	var id [8]byte
	_, _ = rand.Read(id[:])
	s.send(map[string]any{"type": "start", "messageId": "msg_" + hex.EncodeToString(id[:])})
	return s
}

func (s *UIStream) send(chunk any) {
	if s.failed {
		return
	}
	b, err := json.Marshal(chunk)
	if err != nil {
		return
	}
	if _, err := s.w.Write(append(append([]byte("data: "), b...), '\n', '\n')); err != nil {
		s.failed = true // the browser is gone
		return
	}
	s.flush()
}

func (s *UIStream) closeText() {
	if s.textID != "" {
		s.send(map[string]any{"type": "text-end", "id": s.textID})
		s.textID = ""
	}
}

func (s *UIStream) StepStart() { s.send(map[string]any{"type": "start-step"}) }

func (s *UIStream) Text(delta string) {
	if delta == "" {
		return
	}
	if s.textID == "" {
		s.textSeq++
		s.textID = fmt.Sprintf("text-%d", s.textSeq)
		s.send(map[string]any{"type": "text-start", "id": s.textID})
	}
	s.send(map[string]any{"type": "text-delta", "id": s.textID, "delta": delta})
}

func (s *UIStream) ToolCall(id, name string, input json.RawMessage) {
	s.closeText()
	if len(input) == 0 {
		input = json.RawMessage("{}")
	}
	s.send(map[string]any{"type": "tool-input-available", "toolCallId": id, "toolName": name, "input": input, "dynamic": true})
}

func (s *UIStream) ToolResult(id string, res ToolResult) {
	s.send(map[string]any{"type": "tool-output-available", "toolCallId": id, "output": res})
}

// Title sends the name the model gave the chat, as a data part the page applies.
func (s *UIStream) Title(title string) {
	s.send(map[string]any{"type": "data-title", "data": map[string]string{"title": title}})
}

func (s *UIStream) StepEnd() {
	s.closeText()
	s.send(map[string]any{"type": "finish-step"})
}

// Error reports a failure in the stream (the HTTP status is already 200).
func (s *UIStream) Error(msg string) {
	s.closeText()
	s.send(map[string]any{"type": "error", "errorText": msg})
}

// Finish ends the stream.
func (s *UIStream) Finish() {
	s.closeText()
	s.send(map[string]any{"type": "finish"})
	if !s.failed {
		_, _ = s.w.Write([]byte("data: [DONE]\n\n"))
		s.flush()
	}
}
