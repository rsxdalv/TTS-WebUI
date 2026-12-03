package onnx

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// Layout names the files of an unpacked model, found by looking in the archive
// when it was installed (a Piper voice's model is <voice>.onnx, Kitten's is
// model.onnx or model.int8.onnx), so no model has to be described in advance.
// Names are relative to the model's folder; "" = the model has none.
type Layout struct {
	Model   string
	Voices  string
	Tokens  string
	DataDir string // espeak-ng-data
	Lexicon string
}

// kitten's layout for the pinned model, which predates Layout.
var kittenPinned = Layout{Model: "model.int8.onnx", Voices: "voices.bin", Tokens: "tokens.txt", DataDir: "espeak-ng-data"}

// kindSpec is what the platform knows about one kind of model: how the runtime
// is told about its files and which engines it is known to run on.
type kindSpec struct {
	// engines the kind runs on, best first. Only versions somebody ran it on.
	engines []string
	// voices of a model installed from the catalog; 0 = not known (the page then
	// takes a number). The pinned Kitten nano says its own.
	voices int
	// speed is the option that sets the speed; the runtime takes a length scale,
	// which is 1/speed.
	speed    string
	discover func(dir string) (Layout, error)
	args     func(dir string, l Layout) []string
}

var kinds = map[string]kindSpec{
	// kitten: the voice count of 8 is not verified (the runtime accepted sid 0 to
	// 99), voice numbers are not mapped to speaker names, and no clip has been made
	// from micro or mini installed from the catalog.
	"kitten": {
		engines: []string{"v1.13.8"},
		voices:  8, // as the pinned nano: not verified for micro and mini
		speed:   "--kitten-length-scale",
		discover: func(dir string) (Layout, error) {
			l, err := discoverCommon(dir)
			if err != nil {
				return l, err
			}
			l.Voices = "voices.bin"
			if err := needFiles(dir, l.Voices, l.Tokens, l.DataDir); err != nil {
				return l, err
			}
			if l.DataDir == "" {
				return l, fmt.Errorf("the model archive has no espeak-ng-data")
			}
			return l, nil
		},
		args: func(dir string, l Layout) []string {
			return []string{
				"--kitten-model=" + filepath.Join(dir, l.Model),
				"--kitten-voices=" + filepath.Join(dir, l.Voices),
				"--kitten-tokens=" + filepath.Join(dir, l.Tokens),
				"--kitten-data-dir=" + filepath.Join(dir, l.DataDir),
			}
		},
	},
	// vits: Piper voices (the family run so far). Its archives hold <voice>.onnx,
	// tokens.txt and espeak-ng-data.
	"vits": {
		engines: []string{"v1.13.8"},
		speed:   "--vits-length-scale",
		discover: func(dir string) (Layout, error) {
			l, err := discoverCommon(dir)
			if err != nil {
				return l, err
			}
			if _, err := os.Stat(filepath.Join(dir, "lexicon.txt")); err == nil {
				l.Lexicon = "lexicon.txt"
			}
			return l, nil
		},
		args: func(dir string, l Layout) []string {
			a := []string{"--vits-model=" + filepath.Join(dir, l.Model), "--vits-tokens=" + filepath.Join(dir, l.Tokens)}
			if l.DataDir != "" {
				a = append(a, "--vits-data-dir="+filepath.Join(dir, l.DataDir))
			}
			if l.Lexicon != "" {
				a = append(a, "--vits-lexicon="+filepath.Join(dir, l.Lexicon))
			}
			return a
		},
	},
}

// discoverCommon finds the one .onnx file, tokens.txt and espeak-ng-data.
func discoverCommon(dir string) (Layout, error) {
	var l Layout
	ents, err := os.ReadDir(dir)
	if err != nil {
		return l, err
	}
	var models []string
	for _, e := range ents {
		if !e.IsDir() && strings.HasSuffix(e.Name(), ".onnx") {
			models = append(models, e.Name())
		}
	}
	switch len(models) {
	case 0:
		return l, fmt.Errorf("the model archive has no .onnx file")
	case 1:
		l.Model = models[0]
	default:
		return l, fmt.Errorf("the model archive has %d .onnx files (%s): which one is the model is not known", len(models), strings.Join(models, ", "))
	}
	l.Tokens = "tokens.txt"
	if err := needFiles(dir, l.Tokens); err != nil {
		return l, err
	}
	if st, err := os.Stat(filepath.Join(dir, "espeak-ng-data")); err == nil && st.IsDir() {
		l.DataDir = "espeak-ng-data"
	}
	return l, nil
}

func needFiles(dir string, names ...string) error {
	for _, n := range names {
		if n == "" {
			continue
		}
		if _, err := os.Stat(filepath.Join(dir, n)); err != nil {
			return fmt.Errorf("the model archive has no %s", n)
		}
	}
	return nil
}

// Need says what running a catalog model takes: which kind it is, which engine,
// and, when it cannot run yet, why.
type Need struct {
	Kind     string
	Engine   string // sherpa-onnx version, "" when Runnable is false
	Runnable bool
	Reason   string
}

// NeedFor reads a sherpa-onnx tts-models asset name. Only the kinds in kinds.go
// run; the rest of the list is shown with the reason it is not offered.
func NeedFor(asset string) Need {
	e := modelcatalog.ParseName(asset)
	n := Need{Kind: e.Kind}
	switch {
	case e.Kind == "kitten":
	case e.Kind == "vits" && e.Family == "piper":
	default:
		what := e.Kind
		if e.Kind == "vits" {
			what = "vits (" + e.Family + ")"
		}
		n.Reason = what + " models are not wired yet: Kitten and Piper voices run so far"
		return n
	}
	if e.Precision == "fp16" {
		n.Reason = "fp16 models are not tried on the CPU runtime: use the int8 or default one"
		return n
	}
	n.Engine, n.Runnable = kinds[e.Kind].engines[0], true
	return n
}

// ModelPrefix marks the package ids of models installed from the catalog; the
// rest of the id is the archive's name without .tar.bz2.
const ModelPrefix = "onnx:"

// PackageFor is the package id of a catalog model once installed.
func PackageFor(asset string) string {
	return ModelPrefix + strings.TrimSuffix(asset, ".tar.bz2")
}

// Annotate fills what the catalog cannot know about an entry: its package id here,
// the engine it needs, and whether and why it cannot run. For modelcatalog.Server.Annotate.
func Annotate(e *modelcatalog.Entry) {
	switch {
	case e.Origin == "sherpa-onnx" && e.Task == modelcatalog.TaskTTS:
		n := NeedFor(e.Name)
		e.Package, e.Runnable, e.RunNote = PackageFor(e.Name), n.Runnable, n.Reason
		if n.Engine != "" {
			e.Engine = "sherpa-onnx " + n.Engine
		}
	case e.Origin == "sherpa-onnx":
		e.RunNote = "needs an engine for " + e.Task + " that is not built yet"
	default:
		e.RunNote = "a Hugging Face repo needs its own engine, which is not built yet"
	}
}
