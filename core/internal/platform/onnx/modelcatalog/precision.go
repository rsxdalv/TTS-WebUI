package modelcatalog

import (
	"regexp"
	"slices"
	"strings"
)

// precisionWordRe finds the words a model name uses for its quantization.
var precisionWordRe = regexp.MustCompile(`int4|int8|uint8|fp16|float16|fp32|float32|q4f16|q4|q8|bnb4|4bit|8bit|quantized`)

// precisionSpellings are the other ways of writing a precision.
var precisionSpellings = map[string]string{"float16": "fp16", "float32": "fp32", "4bit": "int4", "8bit": "int8"}

// namedPrecisions are the precisions a name states as words of their own, in the
// order it states them, each spelled one way.
func namedPrecisions(name string) []string {
	name = strings.ToLower(name)
	letterOrDigit := func(i int) bool {
		if i < 0 || i >= len(name) {
			return false
		}
		c := name[i]
		return c >= 'a' && c <= 'z' || c >= '0' && c <= '9'
	}
	var out []string
	for _, m := range precisionWordRe.FindAllStringIndex(name, -1) {
		if letterOrDigit(m[0]-1) || letterOrDigit(m[1]) {
			continue
		}
		p := name[m[0]:m[1]]
		if s, ok := precisionSpellings[p]; ok {
			p = s
		}
		out = append(out, p)
	}
	return out
}

// markPrecision tidies Entry.Precision once an entry is listed. The sources read
// only some of the words (and Hugging Face's matches uint8 as int8), so a word the
// name states wins; what a source read stays when the name states it too, or
// states none as a word of its own. "quantized" says it is, not how.
func markPrecision(e *Entry) {
	named := namedPrecisions(strings.TrimSuffix(e.Name, ".tar.bz2"))
	if len(named) == 0 || slices.Contains(named, e.Precision) {
		return
	}
	// a name that says both "quantized" and the type means the type
	for _, p := range named {
		if p != "quantized" {
			e.Precision = p
			return
		}
	}
	e.Precision = named[0]
}

// matchPrecision is the quantization filter (precision=): "" matches all,
// "default" the entries whose name says none.
func matchPrecision(e Entry, want string) bool {
	if want == "" {
		return true
	}
	p := strings.ToLower(want)
	if p == "default" {
		p = ""
	}
	return e.Precision == p
}

func countPrecisions(entries []Entry) map[string]int {
	n := map[string]int{}
	for _, e := range entries {
		p := e.Precision
		if p == "" {
			p = "default"
		}
		n[p]++
	}
	return n
}
