package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestRemoveEnginesAsksFirst(t *testing.T) {
	for _, tc := range []struct {
		name, answer string
		args         []string
		deleted      bool
	}{
		{"enter", "\n", nil, false},
		{"no", "n\n", nil, false},
		{"no input", "", nil, false},
		{"yes", "y\n", nil, true},
		{"--yes", "", []string{"--yes"}, true},
	} {
		dir := t.TempDir()
		venv := filepath.Join(dir, ".venvs", "bark")
		for _, d := range []string{venv, filepath.Join(dir, "installer_scripts")} {
			if err := os.MkdirAll(d, 0o755); err != nil {
				t.Fatal(err)
			}
		}
		// A port nobody listens on, so a running TTS WebUI on this machine does not matter.
		if err := os.WriteFile(filepath.Join(dir, "config.json"), []byte(`{"proxy":{"control_port":1}}`), 0o644); err != nil {
			t.Fatal(err)
		}
		var out strings.Builder
		if _, err := runRemoveEngines(append([]string{"--root", dir}, tc.args...), strings.NewReader(tc.answer), &out); err != nil {
			t.Fatalf("%s: %v", tc.name, err)
		}
		_, err := os.Stat(venv)
		if gone := os.IsNotExist(err); gone != tc.deleted {
			t.Errorf("%s: deleted = %v, want %v\n%s", tc.name, gone, tc.deleted, out.String())
		}
	}
}
