package modelcatalog

import (
	"maps"
	"testing"
)

func facetEntries() []Entry {
	return []Entry{
		{Name: "a-int8", Task: "stt", Origin: "sherpa-onnx", Family: "whisper", Engine: "x", Precision: "int8", StackKey: "a"},
		{Name: "a-fp16", Task: "stt", Origin: "sherpa-onnx", Family: "whisper", Engine: "x", Precision: "fp16", StackKey: "a"},
		{Name: "b", Task: "tts", Origin: "sherpa-onnx", Family: "piper", Engine: "x", License: "MIT", StackKey: "b"},
		{Name: "c", Task: "tts", Origin: "huggingface", Family: "kokoro", License: "apache-2.0", StackKey: "c"},
		{Name: "d", Task: "tts", Origin: "huggingface", Family: "kokoro"},
	}
}

func TestFilteredFacets(t *testing.T) {
	check := func(what string, got, want map[string]int) {
		t.Helper()
		if !maps.Equal(got, want) {
			t.Errorf("%s: got %v, want %v", what, got, want)
		}
	}

	// A dimension ignores its own filter and follows the others.
	f := filteredFacets(facetEntries(), Query{Task: "tts", Runnable: true, Stack: true})
	check("tasks, runnable", f.Tasks, map[string]int{"stt": 1, "tts": 1})
	check("origins, runnable tts", f.Origins, map[string]int{"sherpa-onnx": 1})
	check("families, runnable tts", f.Families, map[string]int{"piper": 1})
	check("licenses, runnable tts", f.Licenses, map[string]int{"mit": 1})

	// Without stacking, builds are counted.
	f = filteredFacets(facetEntries(), Query{})
	check("tasks, builds", f.Tasks, map[string]int{"stt": 2, "tts": 3})
	f = filteredFacets(facetEntries(), Query{Stack: true})
	check("tasks, stacks", f.Tasks, map[string]int{"stt": 1, "tts": 3})
	check("precisions, stacks", f.Precision, map[string]int{"int8": 1, "fp16": 1, "default": 3})

	// The chosen value stays listed when it has nothing.
	f = filteredFacets(facetEntries(), Query{Task: "stt", Origin: "huggingface"})
	check("origins, chosen without hits", f.Origins, map[string]int{"sherpa-onnx": 2, "huggingface": 0})
	check("tasks, chosen without hits", f.Tasks, map[string]int{"tts": 2, "stt": 0})
}

// Every count is the total the search gives once that choice is made.
func TestFacetCountsMatchSearch(t *testing.T) {
	for _, q := range []Query{{}, {Stack: true}, {Stack: true, Runnable: true}, {Task: "tts", Stack: true}, {Text: "a"}} {
		f := filteredFacets(facetEntries(), q)
		for _, dim := range []struct {
			counts map[string]int
			set    func(*Query, string)
		}{
			{f.Tasks, func(q *Query, v string) { q.Task = v }},
			{f.Origins, func(q *Query, v string) { q.Origin = v }},
			{f.Families, func(q *Query, v string) { q.Family = v }},
			{f.Precision, func(q *Query, v string) { q.Precision = v }},
			{f.Licenses, func(q *Query, v string) { q.License = v }},
		} {
			for v, n := range dim.counts {
				picked := q
				dim.set(&picked, v)
				if got := Search(facetEntries(), picked).Total; got != n {
					t.Errorf("%+v, choosing %q: counted %d, search gives %d", q, v, n, got)
				}
			}
		}
	}
}
