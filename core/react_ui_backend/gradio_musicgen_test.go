package react_ui_backend

import "testing"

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
	m := out.get("metadata").(*gradioObject)
	if m.get("model_name") != "facebook/musicgen-small" || m.get("model") != "facebook/musicgen-small" {
		t.Fatalf("metadata %v %v", m.get("model_name"), m.get("model"))
	}
	// an answer without a model is left alone
	bare := obj("metadata", obj("text", "x"))
	musicgenAnswerModelName(bare)
	if bare.get("metadata").(*gradioObject).has("model_name") {
		t.Fatal("model_name made up")
	}
}
