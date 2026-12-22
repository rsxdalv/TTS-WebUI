package modelcatalog

import "testing"

func TestRunnableFilter(t *testing.T) {
	entries := []Entry{
		{Name: "has-engine", Engine: "sherpa-onnx v1.13.8", Runnable: true},
		{Name: "not-yet", RunNote: "needs an engine that is not built yet"},
	}
	if got := Search(entries, Query{Runnable: true}); got.Total != 1 || got.Items[0].Name != "has-engine" {
		t.Errorf("runnable=true: got %d entries %v, want only has-engine", got.Total, got.Items)
	}
	if got := Search(entries, Query{}); got.Total != 2 {
		t.Errorf("without the filter: got %d entries, want 2", got.Total)
	}
}

func TestCountEngines(t *testing.T) {
	entries := []Entry{
		{Name: "a", Engine: "sherpa-onnx v1.13.8"},
		{Name: "b", Engine: "sherpa-onnx v1.13.8"},
		{Name: "c", Engine: "sherpa-onnx v2.0.3"},
		{Name: "d"},
	}
	got := Search(entries, Query{}).Engines
	if len(got) != 2 || got["sherpa-onnx v1.13.8"] != 2 || got["sherpa-onnx v2.0.3"] != 1 {
		t.Errorf("engines = %v", got)
	}
}
