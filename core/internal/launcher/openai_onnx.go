package launcher

// The ONNX models behind POST /v1/audio/speech and /v1/audio/transcriptions. A
// model's name in the API is its package id ("onnx:<archive name>").

import (
	"context"
	"errors"
	"slices"
	"strconv"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/openaiapi"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx"
)

// transcribers is several local speech-to-text backends as one. Their order is the
// order of preference: the first model listed is what "whisper-1" gets when there
// is no Whisper engine.
type transcribers []openaiapi.Transcriber

func (t transcribers) Models(ctx context.Context) (out []string) {
	for _, one := range t {
		out = append(out, one.Models(ctx)...)
	}
	return out
}

func (t transcribers) Transcribe(ctx context.Context, model string, wav []byte, language string) (openaiapi.Transcript, error) {
	for _, one := range t {
		if slices.Contains(one.Models(ctx), model) {
			return one.Transcribe(ctx, model, wav, language)
		}
	}
	return openaiapi.Transcript{}, errors.New("the model is no longer installed")
}

func (t transcribers) Refused(err error) bool {
	return slices.ContainsFunc(t, func(one openaiapi.Transcriber) bool { return one.Refused(err) })
}

// onnxRunner is the part of the platform the adapters use.
type onnxRunner interface {
	Engines(ctx context.Context) []onnx.Engine
	Run(ctx context.Context, r onnx.Request) (onnx.Output, error)
}

func installedONNX(ctx context.Context, p onnxRunner, shape onnx.Shape) (out []onnx.Engine) {
	for _, e := range p.Engines(ctx) {
		// a model that speaks in the voice of a reference clip cannot be asked here
		if e.Installed && e.Shape == shape && !e.Reference {
			out = append(out, e)
		}
	}
	return out
}

func packages(list []onnx.Engine) (out []string) {
	for _, e := range list {
		out = append(out, e.Package)
	}
	return out
}

type onnxSTT struct{ p onnxRunner }

// Models are the installed ones, Whisper first.
func (a onnxSTT) Models(ctx context.Context) []string {
	list := installedONNX(ctx, a.p, onnx.ShapeTranscribe)
	rank := func(e onnx.Engine) int {
		if e.Kind == "whisper" {
			return 0
		}
		return 1
	}
	slices.SortStableFunc(list, func(a, b onnx.Engine) int { return rank(a) - rank(b) })
	return packages(list)
}

func (a onnxSTT) Transcribe(ctx context.Context, model string, wav []byte, language string) (openaiapi.Transcript, error) {
	r := onnx.Request{Package: model, Audio: wav}
	// a language is passed to the families that take one and ignored by the rest
	for _, e := range installedONNX(ctx, a.p, onnx.ShapeTranscribe) {
		if e.Package == model && language != "" && slices.Contains(e.Options, "language") {
			r.Options = map[string]string{"language": language}
		}
	}
	out, err := a.p.Run(ctx, r)
	if err != nil {
		return openaiapi.Transcript{}, onnxError(err)
	}
	t := openaiapi.Transcript{Text: out.Text, Language: language, Duration: out.Seconds}
	for _, s := range out.Segments {
		t.Segments = append(t.Segments, openaiapi.TranscriptSegment{Start: s.Start, End: s.End, Text: s.Text})
	}
	return t, nil
}

func (a onnxSTT) Refused(err error) bool { return errors.As(err, new(onnxRefusal)) }

type onnxSpeaker struct{ p onnxRunner }

func (a onnxSpeaker) Models(ctx context.Context) []string {
	return packages(installedONNX(ctx, a.p, onnx.ShapeSpeech))
}

// Voices are speaker numbers; a model whose count is not known lists only 0.
func (a onnxSpeaker) Voices(ctx context.Context, model string) []string {
	out := []string{"0"}
	for _, e := range installedONNX(ctx, a.p, onnx.ShapeSpeech) {
		if e.Package == model {
			for i := 1; i < e.Voices; i++ {
				out = append(out, strconv.Itoa(i))
			}
		}
	}
	return out
}

// Speak takes a speaker number as the voice. Clients must send a voice and often
// send an OpenAI name ("alloy"), so anything that is not a number is speaker 0.
func (a onnxSpeaker) Speak(ctx context.Context, model, input, voice string, speed float64) ([]byte, error) {
	n, err := strconv.Atoi(voice)
	if err != nil {
		n = 0
	}
	out, err := a.p.Run(ctx, onnx.Request{Package: model, Text: input, Voice: n, Speed: speed})
	if err != nil {
		return nil, onnxError(err)
	}
	if len(out.Files) == 0 {
		return nil, errors.New("the model wrote no clip")
	}
	return out.Files[0].Wav, nil
}

func (a onnxSpeaker) Refused(err error) bool { return errors.As(err, new(onnxRefusal)) }

// onnxRefusal is a request the platform refused, without its "invalid request: ".
type onnxRefusal struct{ msg string }

func (e onnxRefusal) Error() string { return e.msg }

func onnxError(err error) error {
	if errors.Is(err, onnx.ErrInvalid) {
		return onnxRefusal{strings.TrimPrefix(err.Error(), onnx.ErrInvalid.Error()+": ")}
	}
	return err
}
