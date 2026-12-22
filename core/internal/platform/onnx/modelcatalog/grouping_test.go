package modelcatalog

import "testing"

func grouped(asset string) Entry {
	e := described(asset)
	groupName(&e)
	return e
}

func groupedRepo(id string) Entry {
	e := describedRepo(id)
	groupName(&e)
	return e
}

// Builds of one model share a key; another voice, language or author does not.
func TestStackKey(t *testing.T) {
	key := func(n string) string { return grouped(n).StackKey }
	for _, same := range [][2]string{
		{"vits-piper-en_US-amy-low.tar.bz2", "vits-piper-en_US-amy-medium-int8.tar.bz2"},
		{"kitten-nano-en-v0_8-int8.tar.bz2", "kitten-mini-en-v0_8.tar.bz2"},
		{"sherpa-onnx-whisper-tiny.tar.bz2", "sherpa-onnx-whisper-large-v3.tar.bz2"},
		{"sherpa-onnx-whisper-tiny.tar.bz2", "sherpa-onnx-whisper-tiny.en.tar.bz2"},
		{"sherpa-onnx-whisper-distil-large-v3.tar.bz2", "sherpa-onnx-whisper-distil-small.en.tar.bz2"},
		{"sherpa-onnx-paraformer-zh-2025-10-07.tar.bz2", "sherpa-onnx-paraformer-zh-int8-2025-10-07.tar.bz2"},
	} {
		if key(same[0]) != key(same[1]) {
			t.Errorf("should stack: %s (%s) and %s (%s)", same[0], key(same[0]), same[1], key(same[1]))
		}
	}
	for _, other := range [][2]string{
		{"vits-piper-en_US-amy-low.tar.bz2", "vits-piper-en_US-ryan-low.tar.bz2"},
		{"vits-piper-en_US-miro-high.tar.bz2", "vits-piper-es_ES-miro-high.tar.bz2"},
		{"vits-piper-en_US-miro-high.tar.bz2", "vits-piper-en_GB-miro-high.tar.bz2"},
		{"sherpa-onnx-whisper-tiny.tar.bz2", "sherpa-onnx-whisper-distil-large-v3.tar.bz2"},
		{"vits-coqui-bg-cv.tar.bz2", "vits-coqui-cs-cv.tar.bz2"},
		{"vits-mms-deu.tar.bz2", "vits-mms-fra.tar.bz2"},
		{"sherpa-onnx-streaming-zipformer-korean-2024-06-16.tar.bz2", "sherpa-onnx-streaming-zipformer-thai-2024-06-16.tar.bz2"},
		{"UVR_MDXNET_KARA.onnx", "UVR_MDXNET_KARA_2.onnx"},
	} {
		if key(other[0]) == key(other[1]) {
			t.Errorf("should not stack: %s and %s (%s)", other[0], other[1], key(other[0]))
		}
	}
	if groupedRepo("onnx-community/whisper-tiny").StackKey != groupedRepo("onnx-community/whisper-base").StackKey {
		t.Error("sizes of one author's model should stack")
	}
	if groupedRepo("onnx-community/whisper-tiny").StackKey == groupedRepo("Xenova/whisper-tiny").StackKey {
		t.Error("two authors should not stack")
	}
}

func TestWhisperLabels(t *testing.T) {
	for asset, want := range map[string]string{
		"sherpa-onnx-whisper-tiny.tar.bz2":             "tiny, multilingual",
		"sherpa-onnx-whisper-tiny.en.tar.bz2":          "tiny, English only",
		"sherpa-onnx-whisper-distil-large-v3.tar.bz2":  "large v3",
		"sherpa-onnx-whisper-distil-medium.en.tar.bz2": "medium, English only",
	} {
		if got := grouped(asset).VariantLabel; got != want {
			t.Errorf("%s: label %q, want %q", asset, got, want)
		}
	}
	en, multi := groupedRepo("Xenova/whisper-tiny.en"), groupedRepo("Xenova/whisper-tiny")
	if en.Title != "Whisper" || en.StackKey != multi.StackKey {
		t.Errorf("repo tiny.en: title %q, key %q vs %q", en.Title, en.StackKey, multi.StackKey)
	}
}
