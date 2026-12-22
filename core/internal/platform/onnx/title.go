package onnx

import (
	"path"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// FriendlyTitle is the name the app shows for a model installed from the catalog,
// worked out from its archive name (the catalog's ParseName says what the parts
// are): "kitten-mini-en-v0_8" -> "Kitten mini 0.8 (en)", "vits-piper-en_US-amy-low-int8"
// -> "Piper en_US, amy, low, int8". A name it cannot read keeps the archive's name.
func FriendlyTitle(archive string) string {
	base := strings.TrimSuffix(strings.TrimSuffix(archive, ".tar.bz2"), ".onnx")
	e := modelcatalog.ParseName(archive)
	switch {
	case e.Kind == "kitten":
		t := "Kitten"
		if e.Variant != "" {
			t += " " + e.Variant
		}
		if e.Version != "" {
			t += " " + strings.ReplaceAll(strings.TrimPrefix(e.Version, "v"), "_", ".")
		}
		if d := joinNonEmpty(", ", e.Language, e.Precision); d != "" {
			t += " (" + d + ")"
		}
		return t
	case e.Kind == "vits":
		fam := e.Family
		if fam == "vits" {
			fam = "VITS"
		} else {
			fam = capitalize(fam)
		}
		if d := joinNonEmpty(", ", e.Language, e.Voice, e.Quality, e.Precision); d != "" {
			return fam + " " + d
		}
	}
	return base
}

// FamilyOf is the family of a model, as the sidebar groups them: "kitten", "piper",
// another vits collection's name, or the model's kind.
func FamilyOf(m Model) string {
	if m.User && m.Archive.URL != "" {
		if f := modelcatalog.ParseName(path.Base(m.Archive.URL)).Family; f != "" {
			return f
		}
	}
	return m.Kind
}

// The three below read the archive's name, so a pinned model (the Kitten nano's archive is
// kitten-nano-en-v0_8-int8) says the same things as one installed from the catalog.

// voiceOf is the voice and quality of a model ("amy, low"); "" for a family with no voices (Kitten).
func voiceOf(m Model) string {
	if m.Archive.URL == "" {
		return ""
	}
	e := modelcatalog.ParseName(path.Base(m.Archive.URL))
	return joinNonEmpty(", ", e.Voice, e.Quality)
}

// precisionOf is the build of a model ("int8", "fp16"), "" when it has no mark.
func precisionOf(m Model) string {
	if m.Archive.URL == "" {
		return ""
	}
	return modelcatalog.ParseName(path.Base(m.Archive.URL)).Precision
}

// sizeOf is the size of a model of a family that comes in sizes, with its version ("nano 0.8",
// "mini 0.8"); "" for the others (a Piper voice has a quality instead, in voiceOf).
func sizeOf(m Model) string {
	if m.Archive.URL == "" {
		return ""
	}
	e := modelcatalog.ParseName(path.Base(m.Archive.URL))
	if e.Kind != "kitten" {
		return ""
	}
	return joinNonEmpty(" ", e.Variant, strings.ReplaceAll(strings.TrimPrefix(e.Version, "v"), "_", "."))
}

func joinNonEmpty(sep string, parts ...string) string {
	var out []string
	for _, p := range parts {
		if p != "" {
			out = append(out, p)
		}
	}
	return strings.Join(out, sep)
}

func capitalize(s string) string {
	if s == "" {
		return s
	}
	return strings.ToUpper(s[:1]) + s[1:]
}

// familyBuilds: the families that are another build of a model the catalog has in Python, by the extension's
// package. The sidebar puts such a model in that entry; the others are entries of their own.
var familyBuilds = map[string]string{
	"kitten":     "tts_webui_extension.kitten_tts",
	"piper":      "tts_webui_extension.piper_tts",
	"asr-kitten": "tts_webui_extension.kitten_asr",
	"whisper":    "tts_webui_extension.whisper",
}

func buildOf(m Model) string { return familyBuilds[FamilyOf(m)] }
