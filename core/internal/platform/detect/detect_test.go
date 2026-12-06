package detect

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform"
)

// A folder has no main Python env: the platform is never ready, says so, and runs
// only an own-venv entry's python.
func TestDefaultIsTheEnvironmentWithoutAMainPython(t *testing.T) {
	root, _ := paths.New(t.TempDir())
	p := Detect(Options{Root: root})
	if p.Name() != NoMainName {
		t.Fatalf("platform = %s", p.Name())
	}
	st := p.Status(context.Background())
	if st.Ready || !strings.Contains(st.Detail, "no main Python environment") {
		t.Fatalf("status = %+v", st)
	}
	if _, err := p.Command(nil, []string{"python", "-V"}); err == nil {
		t.Error("python ran with no main env")
	}
	// An own-venv entry's python is its own venv's, run directly.
	py := platform.VenvPython(root.Dir(), "pkg")
	if err := os.MkdirAll(filepath.Dir(py), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(py, nil, 0o755); err != nil {
		t.Fatal(err)
	}
	c, err := p.WithEnv([]string{"A=1"}).Command(&platform.Entry{Package: "pkg", Own: true}, []string{"python", "-V"})
	if err != nil || c.Program != py {
		t.Fatalf("own-venv command = %+v, %v", c, err)
	}
	if err := p.Install(context.Background(), func(string) {}); err == nil {
		t.Error("the platform without a main env was installed")
	}
}

// A micromamba env left in the folder is not adopted any more.
func TestAnOldMicromambaEnvIsNotAdopted(t *testing.T) {
	root, _ := paths.New(t.TempDir())
	if err := os.MkdirAll(filepath.Join(root.Dir(), "installer_files", "env"), 0o755); err != nil {
		t.Fatal(err)
	}
	if p := Detect(Options{Root: root}); p.Name() != NoMainName {
		t.Fatalf("platform = %s", p.Name())
	}
}

func TestSystemPythonIsAskedFor(t *testing.T) {
	root, _ := paths.New(t.TempDir())
	p := Detect(Options{Root: root, SystemPython: true})
	if p.Name() != "system" {
		t.Fatalf("platform = %s", p.Name())
	}
}
