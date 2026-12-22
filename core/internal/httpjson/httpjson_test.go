package httpjson

import (
	"net/http"
	"net/http/httptest"
	"reflect"
	"testing"
)

func TestAnswers(t *testing.T) {
	plain := http.Header{"Content-Type": {"application/json"}}
	noStore := http.Header{"Content-Type": {"application/json"}, "Cache-Control": {"no-store"}}
	for _, c := range []struct {
		name   string
		write  func(http.ResponseWriter)
		header http.Header
		body   string
	}{
		{"Write", func(w http.ResponseWriter) { Write(w, 201, map[string]any{"a": "<b>"}) }, plain, "{\"a\":\"\\u003cb\\u003e\"}\n"},
		{"Error", func(w http.ResponseWriter) { Error(w, 201, "no") }, plain, "{\"error\":\"no\"}\n"},
		{"WriteNoStore", func(w http.ResponseWriter) { WriteNoStore(w, 201, []int{1}) }, noStore, "[1]\n"},
		{"ErrorNoStore", func(w http.ResponseWriter) { ErrorNoStore(w, 201, "no") }, noStore, "{\"error\":\"no\"}\n"},
	} {
		rec := httptest.NewRecorder()
		c.write(rec)
		res := rec.Result()
		if res.StatusCode != 201 || !reflect.DeepEqual(res.Header, c.header) || rec.Body.String() != c.body {
			t.Errorf("%s: %d %v %q", c.name, res.StatusCode, res.Header, rec.Body.String())
		}
	}
}
