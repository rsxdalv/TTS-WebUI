package modelcatalog

import (
	"regexp"
	"strings"
)

// "48khz" says Hz outright; of the bare "k" marks only 8k and 16k are rates
// ("20k" is a vocabulary size, "200k" a speaker count).
var sampleRateRe = regexp.MustCompile(`(?:^|[-_./])(8khz|16khz|22khz|22\.05khz|24khz|32khz|44khz|44\.1khz|48khz|8k|16k)(?:$|[-_.])`)

var sampleRates = map[string]int{
	"8k": 8000, "8khz": 8000, "16k": 16000, "16khz": 16000, "22khz": 22050, "22.05khz": 22050,
	"24khz": 24000, "32khz": 32000, "44khz": 44100, "44.1khz": 44100, "48khz": 48000,
}

// markSampleRate sets Entry.SampleRate (Hz) where the name says it; otherwise
// it stays 0, not known.
func markSampleRate(e *Entry) {
	if e.SampleRate != 0 {
		return
	}
	if m := sampleRateRe.FindStringSubmatch(strings.ToLower(e.Name)); m != nil {
		e.SampleRate = sampleRates[m[1]]
	}
}
