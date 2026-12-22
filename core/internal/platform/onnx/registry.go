package onnx

import (
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"sort"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// A model family is one file, kind_<unit>.go, that calls Register in its init.
// The platform learns everything else from the registry: which catalog assets
// the family takes, how its files are found after unpacking, which program runs
// it and with what options, and how its output is read. Adding a family edits no
// other file.

// Shape is what a model takes and gives. Each shape has one control route (its
// name) and one page.
type Shape string

const (
	ShapeSpeech     Shape = "speech"     // text -> audio
	ShapeTranscribe Shape = "transcribe" // audio -> text
	ShapeProcess    Shape = "process"    // audio -> one or more audio files
	ShapeAnalyze    Shape = "analyze"    // audio -> timed segments and/or labels
	ShapePunctuate  Shape = "punctuate"  // text -> text
)

// takesAudio reports whether a run of this shape starts from an audio clip.
func (s Shape) takesAudio() bool {
	return s == ShapeTranscribe || s == ShapeProcess || s == ShapeAnalyze
}

// Layout names the files of an installed model by the role they play, found by
// looking in the folder when it was installed. Paths are relative to the model's
// folder. A role of "" or a missing one means the model has none. The five first
// role names are the field names of entry.json files written before this was a
// map, so those still load.
type Layout map[string]string

const (
	RoleModel   = "Model"
	RoleVoices  = "Voices"
	RoleTokens  = "Tokens"
	RoleDataDir = "DataDir" // espeak-ng-data
	RoleLexicon = "Lexicon"
	RoleEncoder = "Encoder"
	RoleDecoder = "Decoder"
	RoleJoiner  = "Joiner"
)

// Path is the full path of a role's file, "" when the model has none.
func (l Layout) Path(dir, role string) string {
	if l[role] == "" {
		return ""
	}
	return filepath.Join(dir, filepath.FromSlash(l[role]))
}

// Dependency is a second release asset a model needs (a vocoder, an embedding
// model). It is installed into the model's folder, deps/<Role>/, and the layout
// gets Role: the file for a bare .onnx asset, the folder for an archive.
type Dependency struct {
	Role    string
	Release string // sherpa-onnx release tag
	Name    string // asset name
}

// RunInput is one run of a model. Paths are absolute; Dir is a temporary folder
// that is removed after the run.
type RunInput struct {
	Dir    string
	OutDir string // Dir/out: where a program writes audio files
	Wav    string // the input clip, converted to the kind's InputRate and Mono
	// Seconds is the length of the input clip.
	Seconds       float64
	Text          string
	Voice         int
	Speed         float64 // never 0: 1 = normal
	Language      string
	Reference     string // a reference clip, "" = none
	ReferenceText string
	Options       map[string]string // only names the kind lists in Options
}

// Segment is a stretch of the input clip, in seconds.
type Segment struct {
	Start float64 `json:"start"`
	End   float64 `json:"end"`
	Label string  `json:"label,omitempty"` // "speech", a speaker, a keyword
	Text  string  `json:"text,omitempty"`
}

// Label is a class the whole clip was given (a sound tag, a language).
type Label struct {
	Name  string  `json:"name"`
	Score float64 `json:"score,omitempty"`
}

// Result is what a run gave. Files are paths of audio files the program wrote;
// the first one is the main result.
type Result struct {
	Text     string
	Segments []Segment
	Labels   []Label
	Files    []string
	// Midi is the path of a MIDI file the program wrote, "" = none.
	Midi string
}

// Kind is what the platform knows about one model family.
type Kind struct {
	// Name is stored with an installed model (entry.json): never rename one.
	Name  string
	Shape Shape
	// Releases are the sherpa-onnx release tags the family's assets are in.
	Releases []string
	// Match says whether a catalog asset of those releases is of this family. No
	// asset may be matched by two kinds (TestKindsDoNotOverlap).
	Match func(e modelcatalog.Entry) bool
	// PinnedOnly marks a family that no sherpa-onnx release lists: its one model is pinned
	// (pin.go) and Match takes nothing from the catalog lists. TestKindsDoNotOverlap then
	// asks for a pinned model of the kind instead of a listed asset.
	PinnedOnly bool
	// Refuse, when set, says why a matched asset does not run ("" = it runs).
	Refuse func(e modelcatalog.Entry) string
	// Needs, when set, lists second assets to install with a matched one.
	Needs func(e modelcatalog.Entry) []Dependency

	// Program is the runtime program, "sherpa-onnx-offline" (no .exe).
	Program string
	// Self says Program is a subcommand of this executable, not a file of the engine;
	// it gets the engine's ONNX Runtime library as --runtime.
	Self bool
	// Engines the kind runs on, best first; empty = RuntimeVersion. Only versions
	// somebody ran it on.
	Engines []string
	// ThreadsFlag names the thread count option; "" = "--num-threads", "-" = none.
	ThreadsFlag string

	// Discover finds the files in an installed model's folder.
	Discover func(dir string) (Layout, error)
	// Args are the options that name the model's files.
	Args func(dir string, l Layout) []string

	// InputRate is the sample rate the program wants its input at (0 = any), and
	// Mono mixes a stereo clip down first. The input must be 16-bit PCM WAV.
	InputRate int
	Mono      bool
	// Stereo gives the program two channels: a mono clip is copied to both. A
	// program that reads the second channel (Spleeter) fails on mono without it.
	Stereo bool
	// MaxSeconds refuses a longer input clip before the run (0 = no limit).
	MaxSeconds float64

	// RunArgs follow Args for one run: the input, the output and per-run options.
	// A speech kind may leave it nil (speaker, speed, output file, text).
	RunArgs func(l Layout, in RunInput) []string
	// Parse reads the program's output lines (stdout and stderr together). Nil for
	// speech and process kinds, whose result is the files written to OutDir.
	Parse func(output []string, in RunInput) (Result, error)
	// Options are the names a request may put in "options"; CheckOptions, when set,
	// refuses their values before the run.
	Options      []string
	CheckOptions func(options map[string]string) error

	// Speech only. Voices is the speaker count of a model installed from the
	// catalog (0 = not known: the page takes a number). SpeedFlag takes a length
	// scale, 1/speed ("" = the model has no speed). Reference models need a
	// reference clip, ReferenceText ones its words too. Languages are the codes a
	// request may choose, passed as LanguageFlag=<code>.
	Voices        int
	SpeedFlag     string
	Reference     bool
	ReferenceText bool
	Languages     []string
	LanguageFlag  string
}

func (k Kind) engines() []string {
	if len(k.Engines) == 0 {
		return []string{RuntimeVersion}
	}
	return k.Engines
}

var registry = map[string]Kind{}

// Register adds a kind. It panics on a kind that could not work, so a mistake in
// a kind file fails every test at once.
func Register(k Kind) {
	switch {
	case k.Name == "" || k.Match == nil || k.Discover == nil || k.Args == nil || k.Program == "" || len(k.Releases) == 0:
		panic("onnx: kind " + k.Name + " is incomplete")
	case k.Shape != ShapeSpeech && k.Shape != ShapeTranscribe && k.Shape != ShapeProcess && k.Shape != ShapeAnalyze && k.Shape != ShapePunctuate:
		panic("onnx: kind " + k.Name + " has no shape")
	case (k.Shape == ShapeTranscribe || k.Shape == ShapeAnalyze || k.Shape == ShapePunctuate) && k.Parse == nil:
		panic("onnx: kind " + k.Name + " needs Parse")
	case k.Shape != ShapeSpeech && k.RunArgs == nil:
		panic("onnx: kind " + k.Name + " needs RunArgs")
	}
	if _, dup := registry[k.Name]; dup {
		panic("onnx: kind " + k.Name + " registered twice")
	}
	registry[k.Name] = k
}

// Kinds lists the registered kinds by name.
func Kinds() []Kind {
	var out []Kind
	for _, k := range registry {
		out = append(out, k)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Name < out[j].Name })
	return out
}

// kindFor is the kind that takes a catalog entry.
func kindFor(e modelcatalog.Entry) (Kind, bool) {
	for _, k := range Kinds() {
		if slices.Contains(k.Releases, e.Release) && k.Match(e) {
			return k, true
		}
	}
	return Kind{}, false
}

// IsStreaming reports whether an asset name is a streaming (online) model: those
// run on the program "sherpa-onnx", not "sherpa-onnx-offline", so offline kinds
// must not match them.
func IsStreaming(name string) bool {
	n := strings.ReplaceAll(strings.ToLower(name), "non-streaming", "")
	return strings.Contains(n, "streaming") || strings.Contains(n, "-online-")
}

// FindFile is the one file in dir whose name matches the pattern (filepath.Match).
// With several, an int8 build is preferred when preferInt8 is set and the plain
// one otherwise; still several is an error. Discover helpers use it.
func FindFile(dir, pattern string, preferInt8 bool) (string, error) {
	m, err := filepath.Glob(filepath.Join(dir, pattern))
	if err != nil {
		return "", err
	}
	var names, int8s, plain []string
	for _, p := range m {
		n := filepath.Base(p)
		names = append(names, n)
		if strings.Contains(n, "int8") {
			int8s = append(int8s, n)
		} else {
			plain = append(plain, n)
		}
	}
	first, second := plain, int8s
	if preferInt8 {
		first, second = int8s, plain
	}
	for _, set := range [][]string{first, second} {
		if len(set) == 1 {
			return set[0], nil
		}
		if len(set) > 1 {
			break
		}
	}
	if len(names) == 0 {
		return "", fmt.Errorf("the model has no %s", pattern)
	}
	return "", fmt.Errorf("the model has several files like %s (%s): which one is meant is not known", pattern, strings.Join(names, ", "))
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

// discoverCommon finds the one .onnx file, tokens.txt and espeak-ng-data.
func discoverCommon(dir string) (Layout, error) {
	ents, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	var models []string
	for _, e := range ents {
		if !e.IsDir() && strings.HasSuffix(e.Name(), ".onnx") {
			models = append(models, e.Name())
		}
	}
	switch len(models) {
	case 0:
		return nil, fmt.Errorf("the model archive has no .onnx file")
	case 1:
	default:
		return nil, fmt.Errorf("the model archive has %d .onnx files (%s): which one is the model is not known", len(models), strings.Join(models, ", "))
	}
	l := Layout{RoleModel: models[0], RoleTokens: "tokens.txt"}
	if err := needFiles(dir, "tokens.txt"); err != nil {
		return nil, err
	}
	if st, err := os.Stat(filepath.Join(dir, "espeak-ng-data")); err == nil && st.IsDir() {
		l[RoleDataDir] = "espeak-ng-data"
	}
	return l, nil
}
