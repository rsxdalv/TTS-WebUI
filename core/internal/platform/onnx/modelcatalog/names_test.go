package modelcatalog

import "testing"

func described(asset string) Entry {
	e := NewEntry("tts-models", asset)
	describeName(&e)
	return e
}

func describedRepo(id string) Entry {
	e := hfEntry(HFModel{ID: id, PipelineTag: "automatic-speech-recognition"})
	describeName(&e)
	return e
}

// Names as the releases and Hugging Face list them.
func TestDescribeName(t *testing.T) {
	for _, c := range []struct{ name, title, label string }{
		{"vits-piper-en_US-amy-low.tar.bz2", "Piper amy", "low"},
		{"vits-piper-en_US-amy-medium-int8.tar.bz2", "Piper amy", "medium, int8"},
		{"vits-piper-it_IT-riccardo-x_low-fp16.tar.bz2", "Piper riccardo", "x_low, fp16"},
		{"vits-piper-en_GB-southern_english_female_medium.tar.bz2", "Piper southern english female", "medium"},
		{"kitten-nano-en-v0_8-int8.tar.bz2", "Kitten", "nano v0.8, int8"},
		{"kokoro-int8-multi-lang-v1_1.tar.bz2", "Kokoro", "v1.1, int8"},
		{"matcha-icefall-en_US-ljspeech.tar.bz2", "Matcha ljspeech", ""},
		{"matcha-tts-fa_en-khadijah.tar.bz2", "Matcha khadijah", ""},
		{"vits-coqui-de-css10.tar.bz2", "Coqui css10", ""},
		{"vits-mimic3-fa-haaniye_low.tar.bz2", "Mimic3 haaniye", "low"},
		{"vits-mms-deu.tar.bz2", "MMS", ""},
		{"vits-melo-tts-zh_en.tar.bz2", "MeloTTS", ""},
		{"vits-zh-hf-bronya.tar.bz2", "VITS bronya", ""},
		{"vits-ljs.tar.bz2", "VITS ljs", ""},
		{"sherpa-onnx-whisper-tiny.en.tar.bz2", "Whisper", "tiny"},
		{"sherpa-onnx-whisper-large-v3.tar.bz2", "Whisper", "large v3"},
		{"sherpa-onnx-moonshine-base-ja-quantized-2026-02-27.tar.bz2", "Moonshine", "base, quantized, 2026-02-27"},
		{"sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8.tar.bz2", "NeMo Parakeet TDT", "0.6b v2, int8"},
		{"sherpa-onnx-streaming-zipformer-en-20M-2023-02-17-mobile.tar.bz2", "Streaming Zipformer", "20M, mobile, 2023-02-17"},
		{"sherpa-onnx-streaming-zipformer-korean-2024-06-16.tar.bz2", "Streaming Zipformer (Korean)", "2024-06-16"},
		{"sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2025-09-09.tar.bz2", "SenseVoice (zh/en/ja/ko/yue)", "int8, 2025-09-09"},
		{"sherpa-onnx-nemo-ctc-giga-am-v2-russian-2025-04-19.tar.bz2", "NeMo CTC GigaAM (Russian)", "v2, 2025-04-19"},
		{"sherpa-onnx-x-asr-160ms-streaming-zipformer-transducer-zh-en-int8-2026-06-05.tar.bz2", "X-ASR streaming Zipformer transducer (zh/en)", "160ms, int8, 2026-06-05"},
		{"silero_vad_v5.onnx", "Silero VAD", "v5"},
		{"fire_red_vad.int8.onnx", "FireRed VAD", "int8"},
		{"dpdfnet2_48khz_hr.onnx", "DPDFNet HR", "2, 48khz"},
		{"UVR_MDXNET_KARA_2.onnx", "UVR MDX-NET KARA 2", ""},
	} {
		if e := described(c.name); e.Title != c.title || e.VariantLabel != c.label {
			t.Errorf("%s: %q / %q, want %q / %q", c.name, e.Title, e.VariantLabel, c.title, c.label)
		}
	}
	for _, c := range []struct{ id, title, label string }{
		{"onnx-community/Kokoro-82M-v1.0-ONNX", "Kokoro", "82M v1.0"},
		{"Xenova/whisper-tiny.en", "Whisper en", "tiny"},
		{"istupakov/parakeet-tdt-0.6b-v3-onnx", "Parakeet TDT", "0.6b v3"},
		{"xezpeleta/parakeet-tdt-0.6b-v3-basque-onnx-asr", "Parakeet TDT basque ASR", "0.6b v3"},
		{"speaches-ai/piper-en_US-amy-low", "Piper en_US amy", "low"},
		{"someone/tiny-onnx", "Tiny-onnx", ""},
	} {
		if e := describedRepo(c.id); e.Title != c.title || e.VariantLabel != c.label {
			t.Errorf("%s: %q / %q, want %q / %q", c.id, e.Title, e.VariantLabel, c.title, c.label)
		}
	}
}

// Builds of one model share a key; another voice, language or author does not.
func TestStackKey(t *testing.T) {
	key := func(n string) string { return described(n).StackKey }
	for _, same := range [][2]string{
		{"vits-piper-en_US-amy-low.tar.bz2", "vits-piper-en_US-amy-medium-int8.tar.bz2"},
		{"kitten-nano-en-v0_8-int8.tar.bz2", "kitten-mini-en-v0_8.tar.bz2"},
		{"sherpa-onnx-whisper-tiny.tar.bz2", "sherpa-onnx-whisper-large-v3.tar.bz2"},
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
		{"sherpa-onnx-whisper-tiny.tar.bz2", "sherpa-onnx-whisper-tiny.en.tar.bz2"},
		{"vits-coqui-bg-cv.tar.bz2", "vits-coqui-cs-cv.tar.bz2"},
		{"vits-mms-deu.tar.bz2", "vits-mms-fra.tar.bz2"},
		{"sherpa-onnx-streaming-zipformer-korean-2024-06-16.tar.bz2", "sherpa-onnx-streaming-zipformer-thai-2024-06-16.tar.bz2"},
		{"UVR_MDXNET_KARA.onnx", "UVR_MDXNET_KARA_2.onnx"},
	} {
		if key(other[0]) == key(other[1]) {
			t.Errorf("should not stack: %s and %s (%s)", other[0], other[1], key(other[0]))
		}
	}
	if describedRepo("onnx-community/whisper-tiny").StackKey != describedRepo("onnx-community/whisper-base").StackKey {
		t.Error("sizes of one author's model should stack")
	}
	if describedRepo("onnx-community/whisper-tiny").StackKey == describedRepo("Xenova/whisper-tiny").StackKey {
		t.Error("two authors should not stack")
	}
}
