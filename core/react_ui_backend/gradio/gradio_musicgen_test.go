package gradio

import (
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/react_ui_backend/jsjson"
)

func TestMusicgenMelodyTakesALocalCacheFileOrAnAddress(t *testing.T) {
	file := obj("__type", "local_cache_file", "path", "file-input-cache/a.wav")
	if got := musicgenMelody(file); got != "file-input-cache/a.wav" {
		t.Fatalf("local cache file: %v", got)
	}
	if got := musicgenMelody("/a.wav"); got != "/a.wav" {
		t.Fatalf("address: %v", got)
	}
	if got := musicgenMelody(""); got != "" {
		t.Fatalf("empty: %v", got)
	}
}

func TestMusicgenAnswerSaysModelName(t *testing.T) {
	out := obj("metadata", obj("model", "facebook/musicgen-small", "text", "x"))
	musicgenAnswerModelName(out)
	m := out.Get("metadata").(*jsjson.Object)
	if m.Get("model_name") != "facebook/musicgen-small" || m.Get("model") != "facebook/musicgen-small" {
		t.Fatalf("metadata %v %v", m.Get("model_name"), m.Get("model"))
	}
	// an answer without a model is left alone
	bare := obj("metadata", obj("text", "x"))
	musicgenAnswerModelName(bare)
	if bare.Get("metadata").(*jsjson.Object).Has("model_name") {
		t.Fatal("model_name made up")
	}
}
