package extcatalog

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

// UltraSinger pins torch==2.8.0 and depends on three GPL packages (python-Levenshtein, Unidecode, and mutagen through
// yt-dlp[default]). The entry keeps the row's torch and tells uv never to install those three; its extension brings
// permissive stand-ins for the two that are imported. A change of the pinned upstream commit has to be checked again.
func TestUltrasingerEntryKeepsTheRowsTorchAndLeavesOutTheGPLPackages(t *testing.T) {
	root, err := filepath.Abs("../../../../")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(root, "extensions.json")); err != nil {
		t.Skipf("no extensions.json at %s", root)
	}
	s := New(Options{Root: root, Token: "tok"})
	e, err := s.find("tts_webui_extension.ultrasinger")
	if err != nil {
		t.Fatalf("the entry is not in the catalog: %v", err)
	}
	toks, err := shellSplit(e.Str("requirements"))
	if err != nil {
		t.Fatal(err)
	}
	pe := s.platformEntry(e, toks)
	if !pe.Own || pe.Python != "3.12" || pe.TorchRow != "" || pe.TorchCap != "" {
		t.Errorf("platform entry = %+v", pe)
	}
	for _, gpl := range []string{"python-levenshtein", "levenshtein", "unidecode", "mutagen"} {
		if !slices.ContainsFunc(pe.Overrides, func(o string) bool { return o == gpl+"; python_version < '3'" }) {
			t.Errorf("no override keeps %s out: %v", gpl, pe.Overrides)
		}
	}
	for _, torch := range []string{"torch>=", "torchaudio>=", "torchvision>=", "torchcodec>="} {
		if !slices.ContainsFunc(pe.Overrides, func(o string) bool { return strings.HasPrefix(o, torch) }) {
			t.Errorf("no override for %s: %v", torch, pe.Overrides)
		}
	}
}
