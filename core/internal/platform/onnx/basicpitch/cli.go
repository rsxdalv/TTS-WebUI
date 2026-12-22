package basicpitch

import (
	"encoding/binary"
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/audiocpp"
)

// Command is the subcommand of tts-webui that runs Main. The onnx platform starts it as
// a program of its own, like a sherpa-onnx one, so a cancel kills it and a fault in the
// native library does not take the app down.
const Command = "basic-pitch"

// Main transcribes one WAV file:
//
//	tts-webui basic-pitch --runtime=onnxruntime.dll --model=nmp.onnx --input=in.wav --midi=out.mid [--notes=out.json]
func Main(args []string) error {
	p := DefaultParams()
	fs := flag.NewFlagSet(Command, flag.ContinueOnError)
	runtimePath := fs.String("runtime", "", "the ONNX Runtime library")
	modelPath := fs.String("model", "", "Basic Pitch's nmp.onnx")
	input := fs.String("input", "", "a 16-bit PCM WAV file")
	midi := fs.String("midi", "", "where the MIDI file goes")
	notesPath := fs.String("notes", "", "where the notes go as JSON")
	threads := fs.Int("num-threads", 2, "threads of the runtime")
	fs.Float64Var(&p.OnsetThreshold, "onset-threshold", p.OnsetThreshold, "0..1")
	fs.Float64Var(&p.FrameThreshold, "frame-threshold", p.FrameThreshold, "0..1")
	fs.Float64Var(&p.MinNoteMs, "minimum-note-length", p.MinNoteMs, "milliseconds")
	fs.Float64Var(&p.MinFrequency, "minimum-frequency", 0, "Hz, 0 = no limit")
	fs.Float64Var(&p.MaxFrequency, "maximum-frequency", 0, "Hz, 0 = no limit")
	if err := fs.Parse(args); err != nil {
		return err
	}
	if *runtimePath == "" || *modelPath == "" || *input == "" || *midi == "" || fs.NArg() > 0 {
		return fmt.Errorf("--runtime, --model, --input and --midi are needed, and nothing else")
	}
	audio, err := readAudio(*input)
	if err != nil {
		return fmt.Errorf("%s: %w", *input, err)
	}
	model, closeModel, err := Open(*runtimePath, *modelPath, *threads)
	if err != nil {
		return err
	}
	defer closeModel()
	began := time.Now()
	notes, err := Transcribe(model, audio, p)
	if err != nil {
		return err
	}
	if err := os.WriteFile(*midi, MIDI(notes), 0o644); err != nil {
		return err
	}
	if *notesPath != "" {
		b, err := json.Marshal(notes)
		if err != nil {
			return err
		}
		if err := os.WriteFile(*notesPath, b, 0o644); err != nil {
			return err
		}
	}
	fmt.Printf("%d notes from %.1f s of audio in %.2f s\n", len(notes), float64(len(audio))/SampleRate, time.Since(began).Seconds())
	return nil
}

// readAudio reads a WAV file as mono samples at SampleRate.
func readAudio(path string) ([]float32, error) {
	b, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	wav, _, err := audiocpp.ConvertWAV(b, SampleRate, true) // a 44-byte header, then the samples
	if err != nil {
		return nil, err
	}
	out := make([]float32, (len(wav)-44)/2)
	for i := range out {
		out[i] = float32(int16(binary.LittleEndian.Uint16(wav[44+2*i:]))) / 32768
	}
	return out, nil
}
