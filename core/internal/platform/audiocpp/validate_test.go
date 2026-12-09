package audiocpp

// The opt-in validation of models on a throwaway machine (tests/audiocpp-validate/run.sh):
// does each model install, load and give audio back, at the smallest settings. It says nothing
// about quality. AUDIOCPP_VALIDATE_ROOT is a scratch install that already has the platform,
// AUDIOCPP_VALIDATE_MODELS the package names (comma separated), AUDIOCPP_VALIDATE_OUT the
// folder that gets <package>/result.json, the WAVs and the server log. A package written
// <package>+asr is a speech model run as the speech-to-text model its family also is.

import (
	"context"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
	"unicode"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform"
)

// validateReference makes the clips the cloning, conversion and separation models need.
const validateReference = "audiocpp_pocket_tts_small_english_18m_refl_f32"

const (
	validateText          = "Hi there."
	validateReferenceText = "The quick brown fox jumps over the lazy dog, and then it takes a long rest in the sun."
)

type validateFile struct {
	Name    string  `json:"name"`
	Seconds float64 `json:"seconds"`
	Bytes   int     `json:"bytes"`
	// Peak is the loudest 16-bit sample (0 to 1): 0 is silence, 1 with every file is a warning.
	Peak float64 `json:"peak"`
}

type validateResult struct {
	Package string         `json:"package"`
	Family  string         `json:"family"`
	Task    string         `json:"task"`
	SizeMB  int            `json:"size_mb"`
	OK      bool           `json:"ok"`
	Stage   string         `json:"stage"` // install, reference, run, done
	Error   string         `json:"error,omitempty"`
	Options map[string]any `json:"options,omitempty"`
	Install float64        `json:"install_seconds"`
	Run     float64        `json:"run_seconds"`
	Files   []validateFile `json:"files,omitempty"`
	// Heard is a speech-to-text model's transcript of the reference clip, and Match the part of
	// the clip's words it has (low is expected of a model for another language).
	Heard string  `json:"heard,omitempty"`
	Match float64 `json:"match,omitempty"`
}

// wordMatch is the part of the words of want that are in got.
func wordMatch(want, got string) float64 {
	words := func(s string) []string {
		return strings.FieldsFunc(strings.ToLower(s), func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) })
	}
	have := map[string]bool{}
	for _, w := range words(got) {
		have[w] = true
	}
	all, n := words(want), 0
	for _, w := range all {
		if have[w] {
			n++
		}
	}
	if len(all) == 0 {
		return 0
	}
	return float64(n) / float64(len(all))
}

// minimalOptions are the cheapest values of the options that set how much work a run is, and
// something for a required one with no default.
func minimalOptions(m Model) map[string]any {
	out := map[string]any{}
	atLeast := func(o Option, v float64) float64 {
		if o.Min != nil && v < *o.Min {
			v = *o.Min
		}
		if o.Max != nil && v > *o.Max {
			v = *o.Max
		}
		return v
	}
	for _, o := range m.Options {
		number := o.Type == "int" || o.Type == "float"
		switch {
		case number && (o.Name == "num_inference_steps" || o.Name == "num_steps" || o.Name == "steps"):
			out[o.Name] = atLeast(o, 2)
		case number && (o.Name == "duration_sec" || o.Name == "duration_seconds" || o.Name == "seconds"):
			out[o.Name] = atLeast(o, 1)
		case number && m.Family == "outetts" && o.Name == "max_tokens":
			// 96 is below what one chunk needs; left out, the server sizes it from the text.
		case number && (o.Name == "max_tokens" || o.Name == "max_new_tokens"):
			out[o.Name] = atLeast(o, 96)
		case number && (o.Name == "height" || o.Name == "width"):
			out[o.Name] = atLeast(o, 32)
		case number && o.Name == "num_frames":
			out[o.Name] = atLeast(o, 25)
		case number && o.Name == "seed":
			out[o.Name] = atLeast(o, 1)
		case o.Required && o.Default == nil && o.Type == "enum" && len(o.Values) > 0:
			out[o.Name] = o.Values[0]
		case o.Required && o.Default == nil && o.Type == "string" && o.Name != "reference_text":
			out[o.Name] = "A calm female voice."
		}
	}
	return out
}

// wavPeak is the loudest sample of a 16-bit PCM WAV as a part of full scale, -1 when unread.
func wavPeak(b []byte) float64 {
	for at := 12; at+8 <= len(b); {
		size := int(binary.LittleEndian.Uint32(b[at+4:]))
		body := at + 8
		if string(b[at:at+4]) == "data" {
			if size <= 0 || body+size > len(b) {
				size = len(b) - body
			}
			peak := 0
			for i := body; i+1 < body+size; i += 2 {
				v := int(int16(binary.LittleEndian.Uint16(b[i:])))
				if v < 0 {
					v = -v
				}
				if v > peak {
					peak = v
				}
			}
			return float64(peak) / 32768
		}
		if size < 0 {
			break
		}
		at = body + size + size%2
	}
	return -1
}

func TestValidateModels(t *testing.T) {
	dir, names, out := os.Getenv("AUDIOCPP_VALIDATE_ROOT"), os.Getenv("AUDIOCPP_VALIDATE_MODELS"), os.Getenv("AUDIOCPP_VALIDATE_OUT")
	if dir == "" || names == "" || out == "" {
		t.Skip("AUDIOCPP_VALIDATE_ROOT, _MODELS and _OUT are not set")
	}
	root, err := paths.New(dir)
	if err != nil {
		t.Fatal(err)
	}
	p := New(Options{Root: root})
	if st := p.Status(context.Background()); !st.Ready {
		t.Fatalf("no audiocpp platform in %s: %s", dir, st.Detail)
	}
	for _, name := range strings.Split(names, ",") {
		asked := strings.TrimSpace(name)
		pkg, asASR := strings.CutSuffix(asked, "+asr")
		t.Run(asked, func(t *testing.T) {
			folder := filepath.Join(out, asked)
			if err := os.MkdirAll(folder, 0o755); err != nil {
				t.Fatal(err)
			}
			res := validateResult{Package: asked, Stage: "install"}
			var installLog []string
			save := func() {
				b, _ := json.MarshalIndent(res, "", "  ")
				_ = os.WriteFile(filepath.Join(folder, "result.json"), b, 0o644)
				lines := append(installLog, ServerFor(root).Lines()...)
				if len(lines) > 300 {
					lines = lines[len(lines)-300:]
				}
				_ = os.WriteFile(filepath.Join(folder, "server.log"), []byte(strings.Join(lines, "\n")+"\n"), 0o644)
			}
			fail := func(err error) {
				res.Error = err.Error()
				save()
				t.Error(err)
			}
			m, ok := p.modelFor(pkg)
			if !ok {
				fail(fmt.Errorf("%s is not a model of this version", pkg))
				return
			}
			res.Family, res.Task, res.SizeMB = m.Family, m.task(), m.SizeMB()
			if asASR && !m.Transcribes() {
				fail(fmt.Errorf("%s does not transcribe", pkg))
				return
			}
			transcribe := asASR || m.task() == "asr"
			if transcribe {
				res.Task = "asr"
			}
			ctx, cancel := context.WithTimeout(context.Background(), 45*time.Minute)
			defer cancel()

			install := func(pkg string) error {
				if !p.Create(ctx, platform.Entry{Package: pkg}, func(l string) {
					if !strings.Contains(l, "% of ") {
						installLog = append(installLog, l)
						t.Log(l)
					}
				}) {
					return fmt.Errorf("install of %s failed: %s", pkg, installLog[len(installLog)-1])
				}
				return nil
			}
			defer func() {
				save()
				ServerFor(root).Stop()
				if pkg != validateReference { // kept: every later model may need it
					p.Remove(context.Background(), platform.Entry{Package: pkg}, func(string) {})
				}
			}()
			start := time.Now()
			if err := install(pkg); err != nil {
				fail(err)
				return
			}
			res.Install = time.Since(start).Seconds()

			var reference []byte
			if m.audioTask() || transcribe || (m.task() == "tts" && m.Clone && len(m.Voices) == 0) {
				res.Stage = "reference"
				if err := install(validateReference); err != nil {
					fail(err)
					return
				}
				maker, _ := p.modelFor(validateReference)
				clip, err := ServerFor(root).Speak(ctx, SpeakRequest{Model: maker.ID, Input: validateReferenceText})
				if err != nil {
					fail(fmt.Errorf("making the reference clip: %w", err))
					return
				}
				reference = clip.WAV
				_ = os.WriteFile(filepath.Join(folder, "reference.wav"), reference, 0o644)
				ServerFor(root).Stop() // free its memory before the model under test loads
			}

			res.Stage = "run"
			res.Options = minimalOptions(m)
			start = time.Now()
			if transcribe {
				// A speech model's own options are about speaking: none of them go along.
				if m.task() != "asr" {
					res.Options = nil
				}
				// A speech-to-text model: it passes when it hears words in the clip. A transcript
				// needs more than the 96 tokens a smoke run of a generator gets.
				delete(res.Options, "max_tokens")
				clip := reference
				if limit := m.maxSeconds(); limit > 0 {
					if w, err := readPCM16(clip); err == nil && w.frames() > limit*w.Rate {
						w.Samples = w.Samples[:limit*w.Rate*w.Channels]
						clip = w.bytes()
					}
				}
				o, err := ServerFor(root).Transcribe(ctx, TranscribeRequest{Model: m.ID, Audio: clip, Language: "en", Options: res.Options})
				if err != nil {
					fail(err)
					return
				}
				res.Run, res.Heard, res.Match = time.Since(start).Seconds(), o.Text, wordMatch(validateReferenceText, o.Text)
				if strings.TrimSpace(o.Text) == "" {
					fail(fmt.Errorf("the run answered, but heard nothing"))
					return
				}
				res.OK, res.Stage = true, "done"
				t.Logf("%s ok: heard %q (%.0f%% of the words) in %.0f s", pkg, o.Text, 100*res.Match, res.Run)
				return
			}
			var made []ProcessFile
			if m.audioTask() {
				req := ProcessRequest{Model: m.ID, Audio: reference, Options: res.Options}
				if m.needsReference() {
					req.Reference, req.ReferenceText = reference, validateReferenceText
				}
				o, err := ServerFor(root).Process(ctx, req)
				if err != nil {
					fail(err)
					return
				}
				made = o.Files
			} else {
				input := validateText
				if m.Family == "vibevoice" { // takes a "Speaker N:" script, not plain text
					input = "Speaker 1: " + validateText
				}
				req := SpeakRequest{Model: m.ID, Input: input, Options: res.Options}
				if reference != nil {
					req.Reference, req.ReferenceText = reference, validateReferenceText
				}
				clip, err := ServerFor(root).Speak(ctx, req)
				if err != nil {
					fail(err)
					return
				}
				made = []ProcessFile{{Name: "output", WAV: clip.WAV, Seconds: clip.Seconds}}
			}
			res.Run = time.Since(start).Seconds()
			silent := true
			for i, f := range made {
				name := f.Name
				if name == "" || strings.ContainsAny(name, `/\.`) {
					name = fmt.Sprintf("file%d", i)
				}
				vf := validateFile{Name: name, Seconds: f.Seconds, Bytes: len(f.WAV), Peak: wavPeak(f.WAV)}
				res.Files = append(res.Files, vf)
				if vf.Peak != 0 {
					silent = false
				}
				if len(f.WAV) <= 4<<20 { // results go into git
					_ = os.WriteFile(filepath.Join(folder, name+".wav"), f.WAV, 0o644)
				}
			}
			if silent {
				fail(fmt.Errorf("the run answered, but every file is silent"))
				return
			}
			res.OK, res.Stage = true, "done"
			t.Logf("%s ok: %+v in %.0f s", pkg, res.Files, res.Run)
		})
	}
}

func TestMinimalOptionsPassTheirOwnChecks(t *testing.T) {
	for _, m := range Models {
		in := minimalOptions(m)
		if _, err := m.checkOptions(in); err != nil {
			t.Errorf("%s: %v (%v)", m.Package, err, in)
		}
	}
}
