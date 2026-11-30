package onnx

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform"
)

func TestFriendlyTitle(t *testing.T) {
	for in, want := range map[string]string{
		"kitten-mini-en-v0_8.tar.bz2":                   "Kitten mini 0.8 (en)",
		"kitten-micro-en-v0_8.tar.bz2":                  "Kitten micro 0.8 (en)",
		"kitten-nano-en-v0_2-fp16.tar.bz2":              "Kitten nano 0.2 (en, fp16)",
		"vits-piper-en_US-amy-low.tar.bz2":              "Piper en_US, amy, low",
		"vits-piper-en_US-amy-low-int8.tar.bz2":         "Piper en_US, amy, low, int8",
		"vits-piper-en_GB-northern_english_male-medium": "Piper en_GB, northern_english_male, medium",
		"vits-mms-deu.tar.bz2":                          "Mms deu",
		"something-unknown.tar.bz2":                     "something-unknown",
	} {
		if got := FriendlyTitle(in); got != want {
			t.Errorf("FriendlyTitle(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestFamilyOf(t *testing.T) {
	for _, c := range []struct {
		m    Model
		want string
	}{
		{Model{Kind: "kitten"}, "kitten"}, // a pinned model: its kind
		{Model{Kind: "kitten", User: true, Archive: Archive{URL: "https://x/tts-models/kitten-mini-en-v0_8.tar.bz2"}}, "kitten"},
		{Model{Kind: "vits", User: true, Archive: Archive{URL: "https://x/tts-models/vits-piper-en_US-amy-low.tar.bz2"}}, "piper"},
		{Model{Kind: "vits", User: true}, "vits"},
	} {
		if got := FamilyOf(c.m); got != c.want {
			t.Errorf("FamilyOf(%+v) = %q, want %q", c.m, got, c.want)
		}
	}
}

// A model installed before titles were readable (entry.json holds the archive's name as its title) is listed
// with a readable one, and the engine list says its family and language.
func TestEnginesNameInstalledModelsReadably(t *testing.T) {
	root, _ := paths.New(t.TempDir())
	p := New(Options{Root: root, Program: []string{"x"}})
	for _, c := range []struct{ base, kind, lang string }{
		{"kitten-mini-en-v0_8", "kitten", "en"},
		{"vits-piper-en_US-amy-low-int8", "vits", "en_US"},
	} {
		m := Model{Package: PackageFor(c.base), Dir: dirFor(c.base), Title: c.base, Kind: c.kind, User: true, Language: c.lang,
			Archive: Archive{URL: DefaultModelPrefixes[0] + c.base + ".tar.bz2"}}
		dir := filepath.Join(p.ModelsDir(), m.Dir)
		if err := os.MkdirAll(dir, 0o755); err != nil {
			t.Fatal(err)
		}
		b, _ := json.Marshal(manifest{Package: m.Package, Platform: Name, Model: &m})
		if err := os.WriteFile(filepath.Join(dir, platform.EntryFile), b, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	got := map[string]Engine{}
	for _, e := range p.Engines(t.Context()) {
		got[e.Package] = e
	}
	k, pi := got["onnx:kitten-mini-en-v0_8"], got["onnx:vits-piper-en_US-amy-low-int8"]
	if k.Name != "Kitten mini 0.8 (en)" || k.Family != "kitten" || k.Language != "en" || k.Size != "mini 0.8" || k.Precision != "" || k.Voice != "" {
		t.Errorf("kitten: %+v", k)
	}
	if pi.Name != "Piper en_US, amy, low, int8" || pi.Family != "piper" || pi.Language != "en_US" || pi.Voice != "amy, low" || pi.Precision != "int8" {
		t.Errorf("piper: %+v", pi)
	}
}

// The pinned Kitten nano and the Kitten models installed from the catalog describe themselves the same way
// (family, size, precision), so the sidebar and the page treat them as one family.
func TestPinnedKittenDescribesItselfLikeTheCatalogOnes(t *testing.T) {
	nano, ok := ModelFor("tts_webui_onnx.kitten_nano")
	if !ok {
		t.Fatal("no pinned nano")
	}
	if got := FamilyOf(nano); got != "kitten" {
		t.Errorf("family %q", got)
	}
	if got := sizeOf(nano); got != "nano 0.8" {
		t.Errorf("size %q", got)
	}
	if got := precisionOf(nano); got != "int8" {
		t.Errorf("precision %q", got)
	}
	if got := voiceOf(nano); got != "" {
		t.Errorf("voice %q", got)
	}
	piper := Model{Kind: "vits", User: true, Archive: Archive{URL: DefaultModelPrefixes[0] + "vits-piper-en_US-amy-low.tar.bz2"}}
	if got := sizeOf(piper); got != "" {
		t.Errorf("a Piper voice has no size: %q", got)
	}
}

func TestBuildOf(t *testing.T) {
	arch := func(n string) Archive { return Archive{URL: DefaultModelPrefixes[0] + n + ".tar.bz2"} }
	for _, c := range []struct {
		m    Model
		want string
	}{
		{Model{Kind: "kitten"}, "tts_webui_extension.kitten_tts"}, // the pinned nano
		{Model{Kind: "kitten", User: true, Archive: arch("kitten-mini-en-v0_8")}, "tts_webui_extension.kitten_tts"},
		{Model{Kind: "vits", User: true, Archive: arch("vits-piper-en_US-amy-low")}, "tts_webui_extension.piper_tts"},
		{Model{Kind: "vits", User: true, Archive: arch("vits-mms-deu")}, ""},
	} {
		if got := buildOf(c.m); got != c.want {
			t.Errorf("buildOf(%+v) = %q, want %q", c.m, got, c.want)
		}
	}
}
