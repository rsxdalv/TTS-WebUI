package onnx

import (
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// Need says what running a catalog model takes: which kind it is, which engine,
// and, when it cannot run yet, why.
type Need struct {
	Kind     string
	Engine   string // sherpa-onnx version, "" when Runnable is false
	Runnable bool
	Reason   string
}

// NeedFor reads a tts-models asset name (see NeedForEntry).
func NeedFor(asset string) Need { return NeedForEntry(modelcatalog.NewEntry("tts-models", asset)) }

// NeedForEntry says what the registry knows about a sherpa-onnx catalog entry.
// Only registered families run; the rest of the list is shown with the reason.
func NeedForEntry(e modelcatalog.Entry) Need {
	k, ok := kindFor(e)
	if !ok {
		what := e.Kind
		if e.Kind == "vits" {
			what = "vits (" + e.Family + ")"
		}
		if what == "" {
			what = "these " + e.Task
		}
		return Need{Kind: e.Kind, Reason: "this app has no engine setup for " + what + " models yet"}
	}
	n := Need{Kind: k.Name}
	if k.Refuse != nil {
		if n.Reason = k.Refuse(e); n.Reason != "" {
			return n
		}
	}
	n.Engine, n.Runnable = k.engines()[0], true
	return n
}

// ModelPrefix marks the package ids of models installed from the catalog; the
// rest of the id is the asset's name without .tar.bz2 or .onnx.
const ModelPrefix = "onnx:"

func baseName(asset string) string {
	return strings.TrimSuffix(strings.TrimSuffix(asset, ".tar.bz2"), ".onnx")
}

// PackageFor is the package id of a catalog model once installed.
func PackageFor(asset string) string { return ModelPrefix + baseName(asset) }

// Annotate fills what the catalog cannot know about an entry: its package id here,
// its shape, the engine it needs, and whether and why it cannot run. For
// modelcatalog.Server.Annotate.
func Annotate(e *modelcatalog.Entry) {
	fillLicense(e)
	if e.Origin != "sherpa-onnx" {
		e.RunNote = hfRunNote(e)
		return
	}
	q := *e
	if q.Release == "" && q.Task == modelcatalog.TaskTTS {
		q.Release = "tts-models"
	}
	k, matched := kindFor(q)
	n := NeedForEntry(q)
	if matched || q.Task == modelcatalog.TaskTTS {
		e.Package = PackageFor(e.Name)
	}
	if matched {
		e.Shape = string(k.Shape)
	}
	e.Runnable, e.RunNote = n.Runnable, n.Reason
	if n.Runnable && e.Size > maxModelBytes {
		e.Runnable, e.RunNote = false, "larger than the 2 GiB a model may be"
		return
	}
	if n.Engine != "" {
		e.Engine = "sherpa-onnx " + n.Engine
	}
}
