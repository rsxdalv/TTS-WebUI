package uv

import (
	"os"
	"path/filepath"
	"slices"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/gpu"
	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
)

func TestDedupeEnvKeepsTheToolsPathOnWindows(t *testing.T) {
	env := []string{"Path=C:/Windows", "FOO=1", "PATH=C:/tools;C:/Windows", "foo=2"}
	got := dedupeEnv("windows", env)
	if len(got) != 2 || got[0] != "PATH=C:/tools;C:/Windows" || got[1] != "foo=2" {
		t.Fatalf("got %v", got)
	}
	// Elsewhere names are case sensitive.
	if got := dedupeEnv("linux", []string{"Path=a", "PATH=b"}); len(got) != 2 {
		t.Fatalf("linux: %v", got)
	}
}

func TestWithToolsFirstLeavesOnePath(t *testing.T) {
	sep := string(os.PathListSeparator)
	env := []string{"Path=a" + sep + "b", "FOO=1"}
	got := withToolsFirst("windows", env, []string{"tools1", "tools2"})
	want := "PATH=tools1" + sep + "tools2" + sep + "a" + sep + "b"
	if len(got) != 2 || got[0] != "FOO=1" || got[1] != want {
		t.Fatalf("got %v, want PATH %q", got, want)
	}
	if got := withToolsFirst("windows", env, nil); len(got) != 2 || got[0] != "Path=a"+sep+"b" {
		t.Fatalf("no tools must leave the environment alone: %v", got)
	}
}

func TestEnvWithPutsScratchFilesInTheInstallsTempFolder(t *testing.T) {
	root, _ := paths.New(t.TempDir())
	p := New(Options{Root: root, GPU: gpu.CPU})
	tmp := filepath.Join(root.Dir(), "temp")
	env := p.EnvWith([]string{"FOO=1"})
	for _, k := range []string{"TEMP", "TMP", "TMPDIR"} {
		if !slices.Contains(env, k+"="+tmp) {
			t.Fatalf("%s is not %s in %v", k, tmp, env)
		}
	}
	if fi, err := os.Stat(tmp); err != nil || !fi.IsDir() {
		t.Fatalf("the temp folder was not made: %v", err)
	}
	// A caller's own value wins.
	env = p.EnvWith([]string{"TMPDIR=/mine"})
	if !slices.Contains(env, "TMPDIR=/mine") || slices.Contains(env, "TMPDIR="+tmp) {
		t.Fatalf("an explicit TMPDIR must win: %v", env)
	}
}
