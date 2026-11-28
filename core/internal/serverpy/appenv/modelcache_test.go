package appenv

import (
	"os"
	"path/filepath"
	"testing"
)

func TestInstallChoiceReadsThePlatformRecord(t *testing.T) {
	root := t.TempDir()
	if got := InstallChoice(root); got != "" {
		t.Fatalf("no platform: %q", got)
	}
	dir := filepath.Join(root, "platforms", "uv")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	write := func(s string) {
		if err := os.WriteFile(filepath.Join(dir, "platform.json"), []byte(s), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	write(`{"name":"uv","gpu":"CPU"}`)
	if got := InstallChoice(root); got != "" {
		t.Fatalf("an install from before the question: %q", got)
	}
	write(`{"name":"uv","model_cache":"self-contained"}`)
	if got := InstallChoice(root); got != "self-contained" {
		t.Fatalf("got %q", got)
	}
	write(`not json`)
	if got := InstallChoice(root); got != "" {
		t.Fatalf("bad file: %q", got)
	}
}
