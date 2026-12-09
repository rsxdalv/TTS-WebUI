package launcher

import (
	"context"
	"fmt"
	"slices"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx"
)

type fakeONNX struct{ asked onnx.Request }

func (f *fakeONNX) Engines(context.Context) []onnx.Engine {
	return []onnx.Engine{
		{Package: "onnx:moonshine", Kind: "moonshine", Shape: onnx.ShapeTranscribe, Installed: true},
		{Package: "onnx:whisper", Kind: "whisper", Shape: onnx.ShapeTranscribe, Installed: true, Options: []string{"language"}},
		{Package: "onnx:kokoro", Kind: "kokoro", Shape: onnx.ShapeSpeech, Installed: true, Voices: 3},
		{Package: "onnx:pocket", Kind: "pocket", Shape: onnx.ShapeSpeech, Installed: true, Reference: true},
		{Package: "onnx:gone", Kind: "vits", Shape: onnx.ShapeSpeech},
	}
}

func (f *fakeONNX) Run(_ context.Context, r onnx.Request) (onnx.Output, error) {
	f.asked = r
	if r.Voice > 2 {
		return onnx.Output{}, fmt.Errorf("%w: voice must be 0 to 2", onnx.ErrInvalid)
	}
	return onnx.Output{Text: "hello", Files: []onnx.OutputFile{{Wav: []byte("wav")}}}, nil
}

func TestONNXBehindTheOpenAIAPI(t *testing.T) {
	ctx, f := context.Background(), &fakeONNX{}
	stt, tts := transcribers{onnxSTT{f}}, onnxSpeaker{f}
	if got := stt.Models(ctx); !slices.Equal(got, []string{"onnx:whisper", "onnx:moonshine"}) {
		t.Errorf("transcribers, Whisper first: %v", got)
	}
	if got := tts.Models(ctx); !slices.Equal(got, []string{"onnx:kokoro"}) {
		t.Errorf("speakers that need no clip: %v", got)
	}
	if got := tts.Voices(ctx, "onnx:kokoro"); !slices.Equal(got, []string{"0", "1", "2"}) {
		t.Errorf("voices: %v", got)
	}
	if _, err := stt.Transcribe(ctx, "onnx:moonshine", []byte("x"), "lv"); err != nil || f.asked.Options != nil {
		t.Errorf("a language the family does not take: %v %v", err, f.asked.Options)
	}
	if r, err := stt.Transcribe(ctx, "onnx:whisper", []byte("x"), "lv"); err != nil || r.Text != "hello" || f.asked.Options["language"] != "lv" {
		t.Errorf("transcribe: %+v %v %v", r, err, f.asked.Options)
	}
	if _, err := tts.Speak(ctx, "onnx:kokoro", "hi", "alloy", 0); err != nil || f.asked.Voice != 0 {
		t.Errorf("an OpenAI voice name: %v, voice %d", err, f.asked.Voice)
	}
	if _, err := tts.Speak(ctx, "onnx:kokoro", "hi", "7", 0); err == nil || !tts.Refused(err) || err.Error() != "voice must be 0 to 2" {
		t.Errorf("a refusal: %v", err)
	}
}
