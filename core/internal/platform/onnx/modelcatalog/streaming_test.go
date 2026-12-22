package modelcatalog

import (
	"maps"
	"testing"
)

func TestStreaming(t *testing.T) {
	cases := []struct {
		name, task string
		tags       []string
		mode       string
	}{
		{"sherpa-onnx-streaming-zipformer-en-2023-06-26.tar.bz2", "stt", nil, "streaming"},
		{"icefall-asr-zipformer-streaming-wenetspeech-20230615.tar.bz2", "stt", nil, "streaming"},
		{"sherpa-onnx-lstm-en-2023-02-17.tar.bz2", "stt", nil, "streaming"},
		{"someone/Parakeet-Online-onnx", "stt", nil, "streaming"},
		{"someone/model", "stt", []string{"onnx", "streaming"}, "streaming"},
		{"sherpa-onnx-zipformer-en-2023-06-26.tar.bz2", "stt", nil, "offline"},
		{"someone/non-streaming-asr", "stt", nil, "offline"},
		{"someone/onlinelibrary-asr", "stt", nil, "offline"},
		{"someone/Streaming-TTS", "tts", nil, ""},
		{"sherpa-onnx-online-punct-en-2024-08-06.tar.bz2", "punctuation", nil, ""},
	}
	var all []Entry
	for _, c := range cases {
		e := Entry{Name: c.name, Task: c.task, Tags: c.tags}
		markStreaming(&e)
		all = append(all, e)
		if got := streamingMode(e); got != c.mode {
			t.Errorf("%s: mode %q, want %q", c.name, got, c.mode)
		}
		for _, want := range []string{"streaming", "offline"} {
			if matchStreaming(e, want) != (c.mode == want) {
				t.Errorf("%s: filter %s matched wrongly", c.name, want)
			}
		}
		if !matchStreaming(e, "") {
			t.Errorf("%s: no filter must match", c.name)
		}
	}
	if got := countStreaming(all); !maps.Equal(got, map[string]int{"streaming": 5, "offline": 3}) {
		t.Errorf("counts %v", got)
	}
}
