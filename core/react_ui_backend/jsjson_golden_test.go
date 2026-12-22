package react_ui_backend

import (
	"math"
	"testing"
)

// jsonGolden is input and JSON.stringify(JSON.parse(input)) as Node prints it.
var jsonGolden = []struct{ in, want string }{
	{"null", "null"},
	{"true", "true"},
	{"false", "false"},
	{"0", "0"},
	{"-0", "0"},
	{"1.0", "1"},
	{"100", "100"},
	{"-12.5", "-12.5"},
	{"0.30000000000000004", "0.30000000000000004"},
	{"1e20", "100000000000000000000"},
	{"1e21", "1e+21"},
	{"-1.5e300", "-1.5e+300"},
	{"1e-6", "0.000001"},
	{"1e-7", "1e-7"},
	{"1.5e-7", "1.5e-7"},
	{"123456789012345678901234", "1.2345678901234569e+23"},
	{"9007199254740993", "9007199254740992"},
	{"5e-324", "5e-324"},
	{"1e400", "null"},
	{"-1e400", "null"},
	{"1e-400", "0"},
	{"\"\"", "\"\""},
	{"\"<b>&'\"", "\"<b>&'\""},
	{"\"\\u0000\\u0007\\u001f\\b\\f\\n\\r\\t\\\"\\\\\\/\"", "\"\\u0000\\u0007\\u001f\\b\\f\\n\\r\\t\\\"\\\\/\""},
	{"\"\u00e9 \U0001f600 \\u2028\\u2029 \u007f\"", "\"\u00e9 \U0001f600 \u2028\u2029 \u007f\""},
	{"\"\\ud83d\\ude00\"", "\"\U0001f600\""},
	{"[]", "[]"},
	{"{}", "{}"},
	{"[1,[2,[{}]],null]", "[1,[2,[{}]],null]"},
	{"{\"b\":1,\"2\":\"x\",\"1\":\"y\",\"a\":2,\"b\":3,\"01\":4,\"10\":5,\"9\":6}", "{\"1\":\"y\",\"2\":\"x\",\"9\":6,\"10\":5,\"b\":3,\"a\":2,\"01\":4}"},
	{"{\"4294967295\":1,\"4294967294\":2,\"-1\":3,\"1.5\":4,\"0\":5,\"\":6}", "{\"0\":5,\"4294967294\":2,\"4294967295\":1,\"-1\":3,\"1.5\":4,\"\":6}"},
	{" { \"nested\" : { \"z\" : [ { \"1\" : 1 , \"0\" : 0 } ] , \"a\" : \"\" } } ", "{\"nested\":{\"z\":[{\"0\":0,\"1\":1}],\"a\":\"\"}}"},
	{"{\"<a>\":{\"__proto__x\":null}}", "{\"<a>\":{\"__proto__x\":null}}"},
	// A lone surrogate: JavaScript keeps it, this prints U+FFFD.
	{"\"\\ud800\"", "\"\ufffd\""},
}

var jsonGoldenBad = []string{"", " ", "{", "[1,]", "{\"a\":}", "1 2", "{} []", "NaN", "Infinity", "01", "'a'", "tru", "{a:1}", "\"a", "undefined"}

func TestJSONGolden(t *testing.T) {
	for _, c := range jsonGolden {
		v, err := parseJS([]byte(c.in))
		if err != nil {
			t.Errorf("parse %q: %v", c.in, err)
			continue
		}
		if got := stringifyJS(v); got != c.want {
			t.Errorf("%q: got %q, want %q", c.in, got, c.want)
		}
	}
	for _, in := range jsonGoldenBad {
		if _, err := parseJS([]byte(in)); err == nil {
			t.Errorf("%q parsed", in)
		}
	}
}

// What Go code builds and hands to the writer, apart from parsed values.
func TestJSONGoldenBuilt(t *testing.T) {
	o := newJSObject()
	o.set("b", nil)
	o.set("2", 2)
	o.set("a", []any{nil, "x\xffy"})
	o.set("list", []*jsObject{newJSObject()})
	want := "{\"2\":2,\"b\":null,\"a\":[null,\"x\ufffdy\"],\"list\":[{}]}"
	if got := stringifyJS(o); got != want {
		t.Errorf("got %q, want %q", got, want)
	}
	if got := stringifyJS([]any{math.Inf(1), math.Inf(-1), math.NaN(), math.Copysign(0, -1)}); got != "[null,null,null,0]" {
		t.Errorf("non-finite: got %q", got)
	}
}
