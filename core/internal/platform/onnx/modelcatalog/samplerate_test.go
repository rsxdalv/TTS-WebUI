package modelcatalog

import "testing"

func TestMarkSampleRate(t *testing.T) {
	for name, want := range map[string]int{
		"dpdfnet2_48khz_hr.onnx":                                   48000,
		"vocos-22khz-univ.onnx":                                    22050,
		"vocos_24khz.onnx":                                         24000,
		"3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx":        16000,
		"3dspeaker_speech_campplus_sv_zh-cn_16k-common.onnx":       16000,
		"sherpa-onnx-nemo-fast-conformer-ctc-be-de-uk-20k.tar.bz2": 0,
		"sherpa-onnx-whisper-tiny.en.tar.bz2":                      0,
	} {
		e := Entry{Name: name}
		markSampleRate(&e)
		if e.SampleRate != want {
			t.Errorf("%s: %d, want %d", name, e.SampleRate, want)
		}
	}
}
