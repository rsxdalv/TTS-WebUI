package onnx

import (
	"regexp"
	"strings"
)

// asr-kitten: Kitten-ASR Small Enhanced converted to the Qwen3-ASR layout of sherpa-onnx
// (rsxdalv/kitten-asr-small-enhanced-onnx on Hugging Face: conv_frontend.onnx,
// encoder.int8.onnx, decoder.int8.onnx, tokenizer/). Kitten-ASR is Qwen3-ASR with other
// class names, so the files and the program options are the ones of asr-qwen3.
//
// What differs is the prompt. The enhanced checkpoints were trained behind the system
// message "Reference Transcript: {reference}\nEnriched Transcript:" (kittenml's
// reference_context, reference empty) and write their tags as plain text in the answer:
// [Happy]...[/Happy], (emphasis), [Pause_medium], [Whispering], [Accent='american-english'].
// sherpa-onnx puts the --qwen3-asr-hotwords string into the system message, so passing the
// prompt there reproduces Kitten's. Without it the model still writes tags, less steadily.
//
// The program's defaults are too small for tagged text: 128 new tokens and 512 tokens in
// all. The decoder was exported with room for 1024 (the model's own limit caps the option),
// and a 30 s clip is about 375 audio tokens, so 384 new tokens fit.
//
// Not verified: Windows, any engine but v2.0.4, a clip with a reference transcript (no
// option for one: sherpa-onnx splits the hotwords string at commas).
const kittenASRPrompt = "Reference Transcript: \nEnriched Transcript:"

var kittenAccentRe = regexp.MustCompile(`\[Accent\s*=\s*['"]?([^'"\]]+?)['"]?\]`)

func init() {
	k := asrKind("asr-kitten", asrHas("-kitten-asr-"))
	k.PinnedOnly = true // the model is on Hugging Face, in no sherpa-onnx release (pin.go)
	k.Engines = []string{runtimeV204}
	k.MaxSeconds = 30
	k.Discover = qwen3Discover
	k.Args = qwen3Args
	k.RunArgs = func(_ Layout, in RunInput) []string {
		return []string{
			"--qwen3-asr-hotwords=" + kittenASRPrompt,
			"--qwen3-asr-max-total-len=1024",
			"--qwen3-asr-max-new-tokens=384",
			in.Wav,
		}
	}
	// The tags stay in the text; the accent is also a label, since it is a property of the clip.
	k.Parse = func(output []string, _ RunInput) (Result, error) {
		r, err := ParseASR(output)
		if err != nil {
			return r, err
		}
		if m := kittenAccentRe.FindStringSubmatch(r.Text); m != nil {
			r.Labels = append(r.Labels, Label{Name: "accent: " + strings.TrimSpace(m[1])})
		}
		return r, nil
	}
	Register(k)
}
