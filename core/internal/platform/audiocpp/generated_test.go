package audiocpp

import (
	"regexp"
	"strings"
	"testing"
)

// models.generated.json is read by code that panics on a bad file, and every package it
// offers must be something the platform can check: https, a sha256, a size, the GGUF
// among its files, and names that do not collide.
func TestGeneratedModelsAreCompleteAndDistinct(t *testing.T) {
	sha64 := regexp.MustCompile(`^[0-9a-f]{64}$`)
	pkgs, ids, dirs := map[string]bool{}, map[string]bool{}, map[string]bool{}
	n := 0
	for _, m := range Models {
		if pkgs[m.Package] || ids[m.ID] || dirs[m.Dir] {
			t.Errorf("%s: package, id or dir is used twice", m.Package)
		}
		pkgs[m.Package], ids[m.ID], dirs[m.Dir] = true, true, true
		if m.Source != "" {
			continue
		}
		n++
		if m.Verified || m.Family == "" || m.Status == "" {
			t.Errorf("%s: %+v", m.Package, m)
		}
		hasGGUF := false
		for _, g := range m.ModelFiles() {
			found := false
			for _, f := range m.Files {
				found = found || f.Rel == g
			}
			if !found {
				t.Errorf("%s: GGUF %s is not in its files", m.Package, g)
			}
		}
		for _, f := range m.Files {
			if !sha64.MatchString(f.SHA256) || !strings.HasPrefix(f.URL, "https://huggingface.co/") || f.Size <= 0 || strings.Contains(f.Rel, "..") {
				t.Errorf("%s: file %+v", m.Package, f)
			}
			hasGGUF = hasGGUF || f.Rel == m.GGUF
		}
		if !hasGGUF {
			t.Errorf("%s: GGUF %s is not in its files", m.Package, m.GGUF)
		}
		if len(m.Dir) > 40 {
			t.Errorf("%s: dir %q is long for a Windows path", m.Package, m.Dir)
		}
	}
	if n < 10 {
		t.Errorf("only %d generated models: is models.generated.json empty?", n)
	}
}

// A hand-written model stands in for the generated package it names.
func TestAHandWrittenModelReplacesItsGeneratedPackage(t *testing.T) {
	for _, src := range []string{"pocket_tts_english_q8_0", "kokoro_82m_q8_0"} {
		for _, m := range Models {
			if m.Package == "audiocpp_"+src {
				t.Errorf("%s is in the list twice (generated next to the hand-written one)", src)
			}
		}
	}
}
