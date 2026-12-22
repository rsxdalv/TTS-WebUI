package pausetags

import (
	"reflect"
	"testing"
	"time"
)

func TestSplit(t *testing.T) {
	ms := func(n int) Part { return Part{Pause: time.Duration(n) * time.Millisecond} }
	say := func(s string) Part { return Part{Text: s} }
	for _, c := range []struct {
		in     string
		want   []Part
		tagged bool
	}{
		{"Hello there.", nil, false},
		{"[S1] Hi [laughs] [pause] [pause:abc] [pause:-5]", nil, false},
		{"Hello. [pause:500] World.", []Part{say("Hello."), ms(500), say("World.")}, true},
		{"a[PAUSE: 1.5 s]b[pause:250ms]c", []Part{say("a"), ms(1500), say("b"), ms(250), say("c")}, true},
		{"[pause:100] Hi [pause:200]", []Part{ms(100), say("Hi"), ms(200)}, true},
		{"Hi [pause:100] [pause:200]. [pause:0] 你好", []Part{say("Hi"), ms(300), say("你好")}, true},
		{"Hi [pause:0] there", []Part{say("Hi"), say("there")}, true},
		{"[pause:500]", []Part{ms(500)}, true},
		{"[pause:60s]", []Part{ms(60000)}, true},
	} {
		got, tagged, err := Split(c.in)
		if err != nil || tagged != c.tagged || !reflect.DeepEqual(got, c.want) {
			t.Errorf("Split(%q) = %v, %v, %v; want %v, %v", c.in, got, tagged, err, c.want, c.tagged)
		}
	}
}

func TestSplitRefusesALongSilence(t *testing.T) {
	long := ""
	for range 11 {
		long += "[pause:60s]"
	}
	for _, in := range []string{"[pause:60001]", "[pause:61s]", "[pause:99999999999999999999999]", long} {
		if _, tagged, err := Split(in); !tagged || err == nil {
			t.Errorf("Split(%q): tagged %v, err %v; want a refusal", in, tagged, err)
		}
	}
}

func TestFrames(t *testing.T) {
	if got := Frames(24000, 500*time.Millisecond); got != 12000 {
		t.Errorf("Frames = %d", got)
	}
	if got := Frames(22050, 10*time.Millisecond); got != 221 {
		t.Errorf("Frames = %d", got)
	}
}
