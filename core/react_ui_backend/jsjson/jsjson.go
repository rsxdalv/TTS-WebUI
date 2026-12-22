// Package jsjson is JSON that behaves like JavaScript's: Parse is JSON.parse and
// Stringify is JSON.stringify without indentation. Go answers with these bytes
// where the React UI was written against the Next.js server (the data pages, the
// /api/gradio routes), and encoding/json does not produce them.
//
// What it reproduces: key order (integer-like keys first in ascending order, the
// rest in insertion order, a repeated key keeps its first position and takes the
// last value), number formatting (1.0 -> 1, 1e21 -> 1e+21, -0 -> 0, Infinity ->
// null), and string escaping (no HTML escaping, U+2028 and U+2029 raw, control
// characters as \u00xx).
// What it does not: lone surrogate escapes such as "\ud800" become U+FFFD.
//
// A value is one of: nil (null), Undefined, bool, float64, int, string, []any,
// []*Object, *Object or Raw.
package jsjson

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"
)

// UndefinedType is the type of Undefined.
type UndefinedType struct{}

// Undefined is JavaScript's undefined: dropped from objects, null in arrays.
var Undefined = UndefinedType{}

// Raw is a value that writes its own JSON (a Blob, a Buffer).
type Raw interface{ WriteJSON(b *strings.Builder) }

// Object is a plain object with insertion-ordered keys.
type Object struct {
	keys []string
	vals map[string]any
}

// NewObject returns an empty object.
func NewObject() *Object { return &Object{vals: map[string]any{}} }

// Of builds an object from alternating keys and values.
func Of(kv ...any) *Object {
	o := NewObject()
	for i := 0; i+1 < len(kv); i += 2 {
		o.Set(kv[i].(string), kv[i+1])
	}
	return o
}

// Lookup returns the value for key and whether there is one.
func (o *Object) Lookup(key string) (any, bool) {
	v, ok := o.vals[key]
	return v, ok
}

// Get is o[key]: Undefined for a key that is not there, and on a nil object.
func (o *Object) Get(key string) any {
	if o == nil {
		return Undefined
	}
	if v, ok := o.vals[key]; ok {
		return v
	}
	return Undefined
}

// Has reports whether key is there.
func (o *Object) Has(key string) bool {
	_, ok := o.vals[key]
	return ok
}

// Set assigns key, keeping the position of an existing key.
func (o *Object) Set(key string, v any) {
	if _, ok := o.vals[key]; !ok {
		o.keys = append(o.keys, key)
	}
	o.vals[key] = v
}

// Delete removes key.
func (o *Object) Delete(key string) {
	if _, ok := o.vals[key]; !ok {
		return
	}
	delete(o.vals, key)
	if i := slices.Index(o.keys, key); i >= 0 {
		o.keys = slices.Delete(o.keys, i, i+1)
	}
}

// OwnKeys returns the keys in JavaScript's order: array indexes ascending, then
// the rest in insertion order. The slice is the caller's.
func (o *Object) OwnKeys() []string {
	var indexes, rest []string
	for _, k := range o.keys {
		if IsArrayIndex(k) {
			indexes = append(indexes, k)
		} else {
			rest = append(rest, k)
		}
	}
	slices.SortFunc(indexes, func(a, b string) int {
		// no leading zeros: the shorter number is the smaller one
		if len(a) != len(b) {
			return len(a) - len(b)
		}
		return strings.Compare(a, b)
	})
	return append(indexes, rest...)
}

// Clone copies the top level of o, like {...o}.
func (o *Object) Clone() *Object {
	c := NewObject()
	for _, k := range o.OwnKeys() {
		c.Set(k, o.vals[k])
	}
	return c
}

// IsArrayIndex reports whether k is an array index, which JavaScript orders first.
func IsArrayIndex(k string) bool {
	if k == "" || (len(k) > 1 && k[0] == '0') {
		return false
	}
	n, err := strconv.ParseUint(k, 10, 32)
	return err == nil && n < math.MaxUint32
}

// --- JSON.parse ---

// ErrInvalid is what Parse returns for text that is not one JSON value.
var ErrInvalid = errors.New("invalid JSON")

// Parse is JSON.parse: objects become *Object, numbers float64.
func Parse(data []byte) (any, error) {
	dec := json.NewDecoder(bytes.NewReader(data))
	dec.UseNumber()
	v, err := decodeValue(dec)
	if err != nil {
		return nil, ErrInvalid
	}
	if _, err := dec.Token(); err != io.EOF {
		return nil, ErrInvalid
	}
	return v, nil
}

func decodeValue(dec *json.Decoder) (any, error) {
	tok, err := dec.Token()
	if err != nil {
		return nil, err
	}
	switch t := tok.(type) {
	case json.Delim:
		switch t {
		case '{':
			o := NewObject()
			for dec.More() {
				kt, err := dec.Token()
				if err != nil {
					return nil, err
				}
				key, ok := kt.(string)
				if !ok {
					return nil, ErrInvalid
				}
				v, err := decodeValue(dec)
				if err != nil {
					return nil, err
				}
				o.Set(key, v)
			}
			if _, err := dec.Token(); err != nil {
				return nil, err
			}
			return o, nil
		case '[':
			arr := []any{}
			for dec.More() {
				v, err := decodeValue(dec)
				if err != nil {
					return nil, err
				}
				arr = append(arr, v)
			}
			if _, err := dec.Token(); err != nil {
				return nil, err
			}
			return arr, nil
		}
		return nil, ErrInvalid
	case json.Number:
		f, err := strconv.ParseFloat(string(t), 64)
		if err != nil && !errors.Is(err, strconv.ErrRange) {
			return nil, err
		}
		return f, nil
	case string, bool, nil:
		return t, nil
	}
	return nil, ErrInvalid
}

// --- JSON.stringify ---

// Stringify is JSON.stringify(v). It is "" when the result is undefined (v is
// Undefined), which no JSON text is. It panics on a type it does not know.
func Stringify(v any) string {
	var b strings.Builder
	if _, undefined := v.(UndefinedType); !undefined {
		write(&b, v)
	}
	return b.String()
}

func write(b *strings.Builder, v any) {
	switch t := v.(type) {
	case nil, UndefinedType: // Undefined gets here from an array
		b.WriteString("null")
	case bool:
		b.WriteString(strconv.FormatBool(t))
	case float64:
		if math.IsNaN(t) || math.IsInf(t, 0) {
			b.WriteString("null")
		} else {
			b.WriteString(NumberString(t))
		}
	case int:
		b.WriteString(strconv.Itoa(t))
	case string:
		writeString(b, t)
	case []any:
		writeArray(b, t)
	case []*Object:
		writeArray(b, t)
	case *Object:
		b.WriteByte('{')
		first := true
		for _, k := range t.OwnKeys() {
			if _, undefined := t.vals[k].(UndefinedType); undefined {
				continue
			}
			if !first {
				b.WriteByte(',')
			}
			first = false
			writeString(b, k)
			b.WriteByte(':')
			write(b, t.vals[k])
		}
		b.WriteByte('}')
	case Raw:
		t.WriteJSON(b)
	default:
		panic(fmt.Sprintf("jsjson: unexpected value %T", v))
	}
}

func writeArray[T any](b *strings.Builder, a []T) {
	b.WriteByte('[')
	for i, e := range a {
		if i > 0 {
			b.WriteByte(',')
		}
		write(b, e)
	}
	b.WriteByte(']')
}

// NumberString is JavaScript's Number.prototype.toString().
func NumberString(f float64) string {
	switch {
	case math.IsNaN(f):
		return "NaN"
	case math.IsInf(f, 1):
		return "Infinity"
	case math.IsInf(f, -1):
		return "-Infinity"
	case f == 0:
		return "0"
	}
	abs := math.Abs(f)
	if abs >= 1e-6 && abs < 1e21 {
		return strconv.FormatFloat(f, 'f', -1, 64)
	}
	s := strconv.FormatFloat(f, 'e', -1, 64) // like 1e+21 or 1.5e-07
	mantissa, exp, _ := strings.Cut(s, "e")
	sign := exp[0]
	exp = strings.TrimLeft(exp[1:], "0")
	return mantissa + "e" + string(sign) + exp
}

// writeString quotes s as JSON.stringify does: only ", \, control characters and
// lone surrogates are escaped.
func writeString(b *strings.Builder, s string) {
	b.WriteByte('"')
	for i := 0; i < len(s); {
		r, size := utf8.DecodeRuneInString(s[i:])
		switch {
		case r == '"':
			b.WriteString(`\"`)
		case r == '\\':
			b.WriteString(`\\`)
		case r == '\b':
			b.WriteString(`\b`)
		case r == '\f':
			b.WriteString(`\f`)
		case r == '\n':
			b.WriteString(`\n`)
		case r == '\r':
			b.WriteString(`\r`)
		case r == '\t':
			b.WriteString(`\t`)
		case r < 0x20:
			fmt.Fprintf(b, `\u%04x`, r)
		case r == utf8.RuneError && size == 1:
			// Invalid UTF-8 cannot come from JSON.parse; keep the replacement.
			b.WriteRune(utf8.RuneError)
		default:
			b.WriteString(s[i : i+size])
		}
		i += size
	}
	b.WriteByte('"')
}
