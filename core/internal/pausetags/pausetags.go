// Package pausetags reads the [pause:500] tags of a text to be spoken. No model
// knows the tag: the text is cut at it, each stretch is generated on its own and
// the silence is put between them.
package pausetags

import (
	"errors"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode"
)

const (
	// MaxPause is the longest silence of one tag.
	MaxPause = time.Minute
	// MaxTotal is the most silence one text may ask for.
	MaxTotal = 10 * time.Minute
)

// [pause:500] and [pause:500ms] are milliseconds, [pause:1.5s] is seconds.
var tag = regexp.MustCompile(`(?i)\[pause:\s*(\d+(?:\.\d+)?)\s*(ms|s)?\s*\]`)

// Part is a stretch of text to speak, or (with no Text) a silence.
type Part struct {
	Text  string
	Pause time.Duration
}

// Split cuts text at its pause tags. tagged is false when there is none, and then
// there are no parts and the text is to be spoken as it is. A stretch with no
// letter or digit (the "." after a tag) is not spoken, silences that meet are
// added up, and anything else in brackets stays in the text.
func Split(text string) (parts []Part, tagged bool, err error) {
	found := tag.FindAllStringSubmatchIndex(text, -1)
	if found == nil {
		return nil, false, nil
	}
	var total time.Duration
	say := func(s string) {
		s = strings.TrimSpace(s)
		if strings.IndexFunc(s, func(r rune) bool { return unicode.IsLetter(r) || unicode.IsNumber(r) }) >= 0 {
			parts = append(parts, Part{Text: s})
		}
	}
	end := 0
	for _, m := range found {
		say(text[end:m[0]])
		end = m[1]
		unit := time.Millisecond
		if m[4] >= 0 && strings.EqualFold(text[m[4]:m[5]], "s") {
			unit = time.Second
		}
		// The pattern only lets digits through: a number too big to read is +Inf.
		n, _ := strconv.ParseFloat(text[m[2]:m[3]], 64)
		if n > float64(MaxPause/unit) {
			return nil, true, errors.New("a pause tag is at most 60 seconds ([pause:60000])")
		}
		d := time.Duration(n * float64(unit))
		if total += d; total > MaxTotal {
			return nil, true, errors.New("the pause tags add up to more than 10 minutes")
		}
		switch last := len(parts) - 1; {
		case d == 0:
		case last >= 0 && parts[last].Text == "":
			parts[last].Pause += d
		default:
			parts = append(parts, Part{Pause: d})
		}
	}
	say(text[end:])
	return parts, true, nil
}

// HasText says whether there is anything to speak between the pauses.
func HasText(parts []Part) bool {
	for _, p := range parts {
		if p.Text != "" {
			return true
		}
	}
	return false
}

// Frames is the length of a silence in samples per channel at rate.
func Frames(rate int, d time.Duration) int {
	return int((int64(rate)*int64(d) + int64(time.Second)/2) / int64(time.Second))
}
