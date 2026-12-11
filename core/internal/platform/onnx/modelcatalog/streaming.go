package modelcatalog

import (
	"regexp"
	"slices"
	"strings"
)

// A recognizer is streaming when its publisher says so in the name:
// "streaming" (sherpa-onnx-streaming-zipformer-...) or the word "online".
// "non-streaming" says the opposite.
var (
	streamingRe = regexp.MustCompile(`streaming|(^|[-_/.])online([-_/.]|$)`)
	offlineRe   = regexp.MustCompile(`(non|not)[-_]?streaming`)
)

// markStreaming sets Entry.Streaming: the model takes audio as it arrives. Only
// speech recognition is marked; for other tasks the choice does not arise.
func markStreaming(e *Entry) {
	if e.Task != "stt" {
		return
	}
	name := strings.ToLower(e.Name)
	if offlineRe.MatchString(name) {
		return
	}
	e.Streaming = streamingRe.MatchString(name) ||
		// sherpa-onnx runs LSTM transducers with its online recognizer only
		strings.HasPrefix(name, "sherpa-onnx-lstm-") ||
		slices.ContainsFunc(e.Tags, func(t string) bool {
			t = strings.ToLower(t)
			return t == "streaming" || t == "streaming-asr"
		})
}

// streamingMode is "streaming" or "offline" for a speech recognizer, "" for
// everything else.
func streamingMode(e Entry) string {
	switch {
	case e.Streaming:
		return "streaming"
	case e.Task == "stt":
		return "offline"
	}
	return ""
}

// matchStreaming is the streaming filter (streaming=): "streaming", "offline",
// or "" for any. Either value leaves out what is not speech recognition.
func matchStreaming(e Entry, want string) bool {
	return want == "" || strings.EqualFold(streamingMode(e), want)
}

// countStreaming counts the speech recognizers under "streaming" and "offline".
func countStreaming(entries []Entry) map[string]int {
	n := map[string]int{}
	for _, e := range entries {
		if m := streamingMode(e); m != "" {
			n[m]++
		}
	}
	return n
}
