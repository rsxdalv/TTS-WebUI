package modelcatalog

import (
	_ "embed"
	"strings"
)

// Piper publishes a recording of each of its voices beside the voice, and
// sherpa-onnx packages those voices as vits-piper-<locale>-<voice>-<quality>.
// piper_samples.txt lists the <locale>-<voice>-<quality> that have a
// samples/speaker_0.mp3, taken from the file listing of
// huggingface.co/rhasspy/piper-voices (2026-12-11). A voice not listed there
// gets no sample; no other model family has one here.
//
//go:embed piper_samples.txt
var piperSampleList string

var piperSamples = func() map[string]bool {
	m := map[string]bool{}
	for _, v := range strings.Fields(piperSampleList) {
		m[v] = true
	}
	return m
}()

const piperSampleBase = "https://huggingface.co/rhasspy/piper-voices/resolve/main/"

// markSample sets Entry.SampleURL: audio of the model speaking, where a source
// publishes one.
func markSample(e *Entry) {
	voice, ok := strings.CutPrefix(e.Name, "vits-piper-")
	if !ok {
		return
	}
	voice, _, _ = strings.Cut(voice, ".tar")
	for _, p := range []string{"-int8", "-fp16", "-fp32"} {
		voice = strings.TrimSuffix(voice, p)
	}
	if !piperSamples[voice] {
		return
	}
	// A listed voice is <locale>-<voice>-<quality>, and the voice has no "-".
	parts := strings.Split(voice, "-")
	if len(parts) != 3 {
		return
	}
	lang, _, _ := strings.Cut(parts[0], "_")
	e.SampleURL = piperSampleBase + lang + "/" + strings.Join(parts, "/") + "/samples/speaker_0.mp3"
}
