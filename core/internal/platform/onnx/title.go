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

// voiceOf is the voice and quality of a model installed from the catalog ("amy, low"); "" for the others.
func voiceOf(m Model) string {
	if !m.User || m.Archive.URL == "" {
		return ""
	}
	e := modelcatalog.ParseName(path.Base(m.Archive.URL))
	return joinNonEmpty(", ", e.Voice, e.Quality)
}

// precisionOf is the build of a model installed from the catalog ("int8", "fp16"), "" when it has no mark.
func precisionOf(m Model) string {
	if !m.User || m.Archive.URL == "" {
		return ""
	}
	return modelcatalog.ParseName(path.Base(m.Archive.URL)).Precision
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
