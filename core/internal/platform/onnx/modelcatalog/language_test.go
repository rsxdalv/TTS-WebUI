package modelcatalog

import (
	"slices"
	"strings"
	"testing"
)

func TestMatchLanguage(t *testing.T) {
	for _, c := range []struct {
		entry, want string
		match       bool
	}{
		{"en_US", "", true},
		{"", "", true},
		{"", "en", false},
		{"en_US", "en", true},
		{"en_US", " EN ", true},
		{"en_US", "english", true},
		{"en_US", "English", true},
		{"de_DE", "german", true},
		{"de_DE", "germ", true},
		{"de_DE", "ge", false},
		{"en_US", "german", false},
		{"en_US", "en_US", true},
		{"en_US", "en-us", true},
		{"en_GB", "en_US", false},
		{"en", "en_US", false},
		{"deu", "de", true},
		{"de", "deu", true},
		{"eng", "english", true},
		{"yue", "cantonese", true},
		{"multi", "multilingual", true},
		{"multi", "multi", true},
		{"ml", "malay", false},
		{"ml", "malayalam", true},
	} {
		if got := matchLanguage(Entry{Language: c.entry}, c.want); got != c.match {
			t.Errorf("matchLanguage(%q, %q) = %v, want %v", c.entry, c.want, got, c.match)
		}
	}
}

func TestMarkLanguages(t *testing.T) {
	for _, c := range []struct {
		name, languages string
		multi           bool
	}{
		{"sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17.tar.bz2", "zh en ja ko yue", true},
		{"vits-melo-tts-zh_en.tar.bz2", "zh en", true},
		{"vits-melo-tts-en.tar.bz2", "en", false},
		{"sherpa-onnx-whisper-small.tar.bz2", "", true},
		{"sherpa-onnx-whisper-large-v3.tar.bz2", "", true},
		{"sherpa-onnx-whisper-small.en.tar.bz2", "en", false},
		{"sherpa-onnx-whisper-distil-large-v3.tar.bz2", "", false},
		{"sherpa-onnx-whisper-medium-aishell.tar.bz2", "", false},
		{"kokoro-multi-lang-v1_0.tar.bz2", "", true},
		{"sherpa-onnx-paraformer-trilingual-zh-cantonese-en.tar.bz2", "zh yue en", true},
		{"sherpa-onnx-streaming-zipformer-ar_en_id_ja_ru_th_vi_zh-2025-02-10.tar.bz2", "ar en id ja ru th vi zh", true},
		{"sherpa-onnx-nemo-canary-180m-flash-en-es-de-fr-int8.tar.bz2", "en es de fr", true},
		{"matcha-tts-fa_en-musa.tar.bz2", "fa en", true},
		{"vits-piper-en_US-amy-low.tar.bz2", "en", false},
		{"vits-mimic3-bn-multi_low.tar.bz2", "bn", false},
		{"sherpa-onnx-streaming-zipformer-multi-zh-hans-2023-12-12.tar.bz2", "zh", false},
		{"sherpa-onnx-nemo-transducer-giga-am-russian-2024-10-24.tar.bz2", "ru", false},
		{"sherpa-onnx-nemo-stt_de_fastconformer_hybrid_large_pc.tar.bz2", "de", false},
		{"3dspeaker_speech_campplus_sv_zh_en_16k-common_advanced.onnx", "zh en", true},
		{"3dspeaker_speech_eres2net_sv_en_voxceleb_16k.onnx", "en", false},
		{"dpdfnet2_48khz_hr.onnx", "", false},
		{"silero_vad.onnx", "", false},
	} {
		e := NewEntry("asr-models", c.name)
		markLanguages(&e)
		if got := strings.Join(e.Languages, " "); got != c.languages || e.Multilingual != c.multi {
			t.Errorf("%s: %q multi=%v, want %q multi=%v", c.name, got, e.Multilingual, c.languages, c.multi)
		}
	}
}

func TestLanguagesOfHuggingFace(t *testing.T) {
	e := Entry{Origin: "huggingface", Language: "en", Tags: []string{"whisper", "en", "de", "multilingual"}}
	markLanguages(&e)
	if !slices.Equal(e.Languages, []string{"en", "de"}) || !e.Multilingual {
		t.Errorf("got %v multi=%v", e.Languages, e.Multilingual)
	}
}

func TestMatchAndCountEveryLanguage(t *testing.T) {
	sense := NewEntry("asr-models", "sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17.tar.bz2")
	whisper := NewEntry("asr-models", "sherpa-onnx-whisper-small.tar.bz2")
	markLanguages(&sense)
	markLanguages(&whisper)
	for _, want := range []string{"ja", "korean", "cantonese", "zh", "multilingual"} {
		if !matchLanguage(sense, want) {
			t.Errorf("SenseVoice should match %q", want)
		}
	}
	if matchLanguage(sense, "german") || matchLanguage(whisper, "german") {
		t.Error("german should match neither")
	}
	if !matchLanguage(whisper, "multi") || !matchLanguageWord(sense, "ja") {
		t.Error("multi or the typed word did not match")
	}
	n := countLanguages([]Entry{sense, whisper})
	if n["ja"] != 1 || n["multi"] != 2 {
		t.Errorf("counts: %v", n)
	}
}
