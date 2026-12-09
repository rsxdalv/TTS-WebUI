package torchrows

import (
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/gpu"
)

func mustCap(t *testing.T, s string) Cap {
	t.Helper()
	c, ok := ParseCap(s)
	if !ok {
		t.Fatalf("cannot parse %q", s)
	}
	return c
}

func TestParseCap(t *testing.T) {
	for in, want := range map[string]Cap{"8.6": {8, 6}, " 12.0 ": {12, 0}, "6.1": {6, 1}} {
		if got, ok := ParseCap(in); !ok || got != want {
			t.Errorf("ParseCap(%q) = %v, %v", in, got, ok)
		}
	}
	for _, in := range []string{"", "x", "8", "[N/A]"} {
		if _, ok := ParseCap(in); ok {
			t.Errorf("ParseCap(%q) must fail", in)
		}
	}
}

// The cards people ask about, against the builds that run them (torch 2.13.0).
func TestBuildsForCards(t *testing.T) {
	cases := []struct {
		card, cap string
		want      string // Tags of BuildsFor(cap, "2.13.0")
	}{
		{"GTX 750 Ti (Maxwell)", "5.0", "cu126"},
		{"GTX 980 (Maxwell)", "5.2", "cu126"},
		{"GTX 1070 (Pascal)", "6.1", "cu126"},
		{"Tesla V100 / Titan V (Volta)", "7.0", "cu126"},
		{"RTX 2080 / GTX 1660 (Turing)", "7.5", "cu126, cu129, cu130, cu132"},
		{"A100 (Ampere)", "8.0", "cu126, cu129, cu130, cu132"},
		{"RTX 3090 (Ampere)", "8.6", "cu126, cu129, cu130, cu132"},
		{"RTX 4090 (Ada)", "8.9", "cu126, cu129, cu130, cu132"},
		{"H100 (Hopper)", "9.0", "cu126, cu129, cu130, cu132"},
		{"B200 (Blackwell)", "10.0", "cu129, cu130, cu132"},
		{"RTX 5090 (Blackwell)", "12.0", "cu129, cu130, cu132"},
		{"DGX Spark GB10", "12.1", "cu129, cu130, cu132"},
		{"Tesla K80 (Kepler)", "3.7", ""},
	}
	for _, c := range cases {
		got := Tags(BuildsFor(mustCap(t, c.cap), "2.13.0"))
		if got != c.want {
			t.Errorf("%s (%s): builds %q, want %q", c.card, c.cap, got, c.want)
		}
	}
}

// Newest CUDA first, which is what a caller that wants the newest takes [0] of.
func TestBuildsForNewestFirst(t *testing.T) {
	b := BuildsFor(mustCap(t, "8.6"), "2.13.0")
	if len(b) == 0 || b[0].Tag != "cu132" {
		t.Fatalf("RTX 3090 on 2.13.0: %v", Tags(b))
	}
	for i := 1; i < len(b); i++ {
		if b[i-1].CUDA < b[i].CUDA { // same width ("12.9", "13.0"), so a string compare orders them
			t.Errorf("%s before %s: not newest first", b[i-1].Tag, b[i].Tag)
		}
	}
}

// The reason a plain torch bump is not one line: the index of cu128 ends at 2.11.0.
func TestTorchVersionsPerBuild(t *testing.T) {
	has := func(tag, v string) bool {
		b, ok := CUDABuildByTag(tag)
		return ok && b.HasTorch(v)
	}
	if !has("cu128", "2.11.0") || has("cu128", "2.13.0") {
		t.Error("cu128 stops at 2.11.0")
	}
	if has("cu129", "2.12.0") || has("cu129", "2.14.1") {
		t.Error("cu129 has gaps: no 2.12.0, no 2.14.x")
	}
	if !has("cu130", "2.14.1") || !has("cu126", "2.14.1") {
		t.Error("cu130 and cu126 carry 2.14.1")
	}
	if got := BuildsFor(mustCap(t, "8.6"), "9.9.9"); len(got) != 0 {
		t.Errorf("unknown torch version: %v", Tags(got))
	}
}

// Every build of the table is listed once, and its tag is what rows use.
func TestTableIsConsistent(t *testing.T) {
	seen := map[string]bool{}
	for _, b := range CUDABuilds {
		if seen[b.Tag] {
			t.Errorf("%s twice", b.Tag)
		}
		seen[b.Tag] = true
		if want := "cu" + strings.ReplaceAll(b.CUDA, ".", ""); want != b.Tag {
			t.Errorf("%s is CUDA %s", b.Tag, b.CUDA)
		}
		if len(b.Cubins) == 0 || len(b.Torch) == 0 {
			t.Errorf("%s has no cubins or no torch versions", b.Tag)
		}
	}
}

// The table must agree with the detector it sits beside: gpu.ComputeCapBelowCU128
// says which cards the main row's build cannot run, and the table says it too.
func TestAgreesWithTheLegacyDetector(t *testing.T) {
	cu128, ok := CUDABuildByTag(CUDATag)
	if !ok {
		t.Fatalf("the main row's build %s is not in the table", CUDATag)
	}
	for _, c := range []string{"3.5", "3.7", "5.0", "5.2", "6.0", "6.1", "7.0", "7.2", "7.5", "8.0", "8.6", "8.9", "9.0", "10.0", "12.0"} {
		cap := mustCap(t, c)
		legacyOnly := gpu.ComputeCapBelowCU128(c)
		if legacyOnly == cu128.Supports(cap) {
			t.Errorf("cap %s: gpu.ComputeCapBelowCU128 = %v but %s.Supports = %v", c, legacyOnly, CUDATag, cu128.Supports(cap))
		}
	}
}

// The check that would have caught the 2.13 problem: every CUDA row of rows must
// name a torch version its build has. Bump a row past its build's index and this
// says which row to move (bump TorchVersion to 2.13.0 and it names cu128).
func TestRowsPointAtTorchVersionsTheirBuildHas(t *testing.T) {
	for _, r := range rows {
		b, isCUDA := CUDABuildByTag(r.Name)
		if !isCUDA {
			continue
		}
		if !b.HasTorch(r.Torch) {
			t.Errorf("row %s installs torch %s but the %s index does not carry it (it has %s)",
				r.Name, r.Torch, b.Tag, strings.Join(b.Torch, ", "))
		}
	}
}

// Kepler: the oldest torch (cu118, 2.7.1) has sm_37 only, so a Tesla K80 (3.7) has a build
// and the 3.5 cards do not.
func TestKeplerBuilds(t *testing.T) {
	if got := Tags(BuildsFor(mustCap(t, "3.7"), KeplerTorchVersion)); got != "cu118" {
		t.Errorf("Tesla K80 on %s: %q", KeplerTorchVersion, got)
	}
	for _, c := range []string{"3.0", "3.5"} {
		if got := BuildsFor(mustCap(t, c), KeplerTorchVersion); len(got) != 0 {
			t.Errorf("compute capability %s has builds %s, a 3.7 cubin does not run on it", c, Tags(got))
		}
	}
	if got := BuildsFor(mustCap(t, "3.7"), TorchVersion); len(got) != 0 {
		t.Errorf("no build of torch %s has Kepler: %s", TorchVersion, Tags(got))
	}
}
