package gradio

// The gradio route's JavaScript values. The Next route parses JSON with
// JSON.parse and answers with JSON.stringify (see package jsjson), so the route
// works on those values: jsjson's, plus jsBlob and jsBuffer.

import (
	"fmt"
	"math"
	"strconv"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/react_ui_backend/jsjson"
)

// undefined is JavaScript's undefined: dropped from objects, null in arrays.
var undefined = jsjson.Undefined

// jsBlob is a Blob from fetch(...).blob(). JSON.stringify prints it as {}. name is the file name the bytes came from ("" when
// there is none, a data: URL); it is the name the upload carries, because the engine's file inputs check the extension.
type jsBlob struct {
	data []byte
	name string
}

func (jsBlob) WriteJSON(b *strings.Builder) { b.WriteString("{}") }

// jsBuffer is a Node Buffer from fs.readFile; name is the file's own name.
type jsBuffer struct {
	data []byte
	name string
}

func (t jsBuffer) WriteJSON(b *strings.Builder) {
	b.WriteString(`{"type":"Buffer","data":[`)
	for i, c := range t.data {
		if i > 0 {
			b.WriteByte(',')
		}
		b.WriteString(strconv.Itoa(int(c)))
	}
	b.WriteString("]}")
}

// obj builds an object from alternating keys and values.
func obj(kv ...any) *jsjson.Object { return jsjson.Of(kv...) }

// parseJSON parses data like JSON.parse.
func parseJSON(data []byte) (any, error) { return jsjson.Parse(data) }

// stringifyJSON returns JSON.stringify(v). ok is false when the result is
// undefined (v is undefined).
func stringifyJSON(v any) (string, bool) {
	s := jsjson.Stringify(v)
	return s, s != ""
}

// --- JavaScript property access ---

// errTypeError stands for a TypeError thrown by property access on null or
// undefined, or by calling something that is not a function.
type errTypeError struct{ msg string }

func (e errTypeError) Error() string { return "TypeError: " + e.msg }

func typeError(format string, args ...any) error {
	return errTypeError{fmt.Sprintf(format, args...)}
}

// prop is v[key]. It fails like JavaScript on null and undefined.
func prop(v any, key string) (any, error) {
	switch t := v.(type) {
	case nil, jsjson.UndefinedType:
		return nil, typeError("Cannot read properties of %s (reading '%s')", jsTypeName(v), key)
	case *jsjson.Object:
		return t.Get(key), nil
	case []any:
		if key == "length" {
			return float64(len(t)), nil
		}
		if jsjson.IsArrayIndex(key) {
			i, _ := strconv.Atoi(key)
			if i < len(t) {
				return t[i], nil
			}
		}
		return undefined, nil
	case string:
		if key == "length" {
			return float64(len([]rune(t))), nil
		}
		if jsjson.IsArrayIndex(key) {
			units := utf16Units(t)
			i, _ := strconv.Atoi(key)
			if i < len(units) {
				return units[i], nil
			}
		}
		return undefined, nil
	}
	return undefined, nil
}

// index is v[i].
func index(v any, i int) (any, error) { return prop(v, strconv.Itoa(i)) }

// optProp is v?.[key]: undefined instead of a TypeError for null and undefined.
func optProp(v any, key string) any {
	if v == nil || v == undefined {
		return undefined
	}
	r, _ := prop(v, key)
	return r
}

func jsTypeName(v any) string {
	if v == nil {
		return "null"
	}
	return "undefined"
}

// utf16Units splits s into JavaScript string elements (UTF-16 code units).
func utf16Units(s string) []string {
	var out []string
	for _, r := range s {
		if r >= 0x10000 {
			// Surrogate halves cannot be represented as valid UTF-8 on their
			// own; keep the pair as one element.
			out = append(out, string(r), "")
			continue
		}
		out = append(out, string(r))
	}
	return out
}

// objectView returns what Object.entries / {...v} / destructuring see for v.
// Null and undefined throw.
func objectView(v any) (*jsjson.Object, error) {
	switch t := v.(type) {
	case nil, jsjson.UndefinedType:
		return nil, typeError("Cannot convert undefined or null to object")
	case *jsjson.Object:
		return t, nil
	case []any:
		o := jsjson.NewObject()
		for i, e := range t {
			o.Set(strconv.Itoa(i), e)
		}
		return o, nil
	case string:
		o := jsjson.NewObject()
		for i, u := range utf16Units(t) {
			o.Set(strconv.Itoa(i), u)
		}
		return o, nil
	}
	return jsjson.NewObject(), nil
}

// isTruthy is JavaScript's ToBoolean.
func isTruthy(v any) bool {
	switch t := v.(type) {
	case nil, jsjson.UndefinedType:
		return false
	case bool:
		return t
	case float64:
		return t != 0 && !math.IsNaN(t)
	case string:
		return t != ""
	}
	return true
}
