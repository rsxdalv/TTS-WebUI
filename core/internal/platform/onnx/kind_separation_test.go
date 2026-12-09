package onnx

import (
	"os"
	"path/filepath"
	"slices"
	"testing"

)

func separationKind(t *testing.T) Kind {
	t.Helper()
	for _, k := range Kinds() {
		if k.Name == "separation" {
			return k
		}
	}
	t.Fatal("no separation kind")
	return Kind{}
}

// All 21 assets of the release are matched, nothing else is.
func TestSeparationMatchesTheRelease(t *testing.T) {
	k := separationKind(t)
	n := 0
	for _, e := range snapshotEntries(t) {
		if e.Release != "source-separation-models" {
			if k.Match(e) && slices.Contains(k.Releases, e.Release) {
				t.Errorf("%s matched", e.Name)
			}
			continue
		}
		if !k.Match(e) {
			t.Errorf("%s not matched", e.Name)
			continue
		}
		if !NeedForEntry(e).Runnable {
			t.Errorf("%s is not runnable", e.Name)
		}
		n++
	}
	if n != 21 {
		t.Errorf("matched %d, want 21", n)
	}
	t.Logf("separation matches %d catalog names", n)
}

func TestSeparationDiscoverAndArgs(t *testing.T) {
	k := separationKind(t)
	touch := func(dir string, names ...string) {
		for _, n := range names {
			if err := os.WriteFile(filepath.Join(dir, n), []byte("x"), 0o644); err != nil {
				t.Fatal(err)
			}
		}
	}
	sp := t.TempDir()
	touch(sp, "vocals.fp16.onnx", "accompaniment.fp16.onnx")
	l, err := k.Discover(sp)
	if err != nil {
		t.Fatal(err)
	}
	args := k.Args(sp, l)
	if len(args) != 2 || args[0] != "--spleeter-vocals="+filepath.Join(sp, "vocals.fp16.onnx") {
		t.Fatalf("%v", args)
	}
	uvr := t.TempDir()
	touch(uvr, "UVR_MDXNET_9482.onnx")
	l, err = k.Discover(uvr)
	if err != nil {
		t.Fatal(err)
	}
	if a := k.Args(uvr, l); len(a) != 1 || a[0] != "--uvr-model="+filepath.Join(uvr, "UVR_MDXNET_9482.onnx") {
		t.Fatalf("%v", a)
	}
	if k.Mono {
		t.Error("separation keeps stereo")
	}
	in := RunInput{Wav: "in.wav", OutDir: "out"}
	r, err := k.Parse(nil, in)
	if err != nil || len(r.Files) != 2 || filepath.Base(r.Files[0]) != "vocals.wav" {
		t.Fatalf("%v %v", r, err)
	}
	if ra := k.RunArgs(l, in); len(ra) != 3 {
		t.Fatalf("%v", ra)
	}
	if _, err := k.Discover(t.TempDir()); err == nil {
		t.Error("an empty folder has no model")
	}
}
