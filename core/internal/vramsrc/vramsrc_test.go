package vramsrc

import (
	"context"
	"errors"
	"reflect"
	"testing"
)

func TestParseComputeApps(t *testing.T) {
	got := ParseComputeApps("1234, 1500\n5678, [N/A]\n 91, 20\n1234, 100\nbroken line\n")
	want := map[int]float64{1234: 1600, 91: 20}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %v, want %v", got, want)
	}
}

// A python behind a micromamba, and a worker below it: the source is the
// micromamba's pid, the memory is the python's and the worker's.
func TestAggregateCountsTheWholeTree(t *testing.T) {
	src := []Source{
		{Name: "Gradio host", Platform: "PyTorch", PID: 10},
		{Name: "Kokoro", Platform: "PyTorch", PID: 20},
	}
	perPID := map[int]float64{11: 500, 12: 250, 20: 100, 99: 4000}
	parents := map[int]int{11: 10, 12: 11, 20: 1, 99: 1}
	got := Aggregate(src, perPID, parents)
	if len(got) != 2 || got[0].VRAM != 750 || got[1].VRAM != 100 {
		t.Fatalf("got %+v", got)
	}
}

func TestAggregateCountsAProcessOnce(t *testing.T) {
	src := []Source{{Name: "outer", PID: 1}, {Name: "inner", PID: 2}}
	got := Aggregate(src, map[int]float64{2: 300}, map[int]int{2: 1})
	if got[0].VRAM != 300 || got[1].VRAM != 0 {
		t.Fatalf("a pid under two sources was counted twice: %+v", got)
	}
}

func TestAggregateWithoutAParentMap(t *testing.T) {
	got := Aggregate([]Source{{Name: "a", PID: 7}}, map[int]float64{7: 64, 8: 1}, nil)
	if got[0].VRAM != 64 {
		t.Fatalf("got %+v", got)
	}
}

func TestSourcesAreSortedAndNeedAPid(t *testing.T) {
	Set("a", func() []Source {
		return []Source{{Name: "zeta", Platform: "PyTorch", PID: 3}, {Name: "gone", Platform: "PyTorch"}}
	})
	Set("b", func() []Source {
		return []Source{{Name: "audio.cpp", Platform: "audio.cpp", PID: 9}, {Name: "alpha", Platform: "PyTorch", PID: 2}}
	})
	t.Cleanup(func() { Set("a", nil); Set("b", nil) })
	var names []string
	for _, s := range Sources() {
		names = append(names, s.Name)
	}
	// By platform, then name; a source without a pid is not listed.
	if want := []string{"alpha", "zeta", "audio.cpp"}; !reflect.DeepEqual(names, want) {
		t.Fatalf("got %v, want %v", names, want)
	}
}

func TestCollectWithoutSourcesAsksNothing(t *testing.T) {
	res := Collect(context.Background(), func(context.Context, ...string) ([]byte, error) {
		t.Fatal("nothing is running, so nothing is asked")
		return nil, errors.New("unreachable")
	})
	if !res.Measured || len(res.Sources) != 0 {
		t.Fatalf("got %+v", res)
	}
}
