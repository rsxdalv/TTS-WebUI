package launcher

// The audio.cpp speech-to-text models behind POST /v1/audio/transcriptions.

import (
	"context"
	"errors"
	"slices"

	"github.com/rsxdalv/TTS-WebUI/core/internal/openaiapi"
	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/audiocpp"
)

type audioCppSTT struct{ root paths.Root }

// Models are the installed ones: speech-to-text models first, the smallest of them first (what
// "whisper-1" gets when there is no Whisper engine), then speech models that also transcribe,
// and last SAMSONE, which describes audio rather than writing out the words.
func (a audioCppSTT) Models(ctx context.Context) []string {
	st := audiocpp.Status(ctx, a.root)
	if !st.Ready {
		return nil
	}
	var in []audiocpp.ModelInfo
	for _, m := range st.Models {
		if m.Installed && m.Transcribes {
			in = append(in, m)
		}
	}
	rank := func(m audiocpp.ModelInfo) int {
		switch {
		case m.Family == "samsone":
			return 3
		case m.Task != "asr":
			return 2
		case m.MaxSeconds > 0:
			return 1 // hears only a short clip
		}
		return 0
	}
	slices.SortStableFunc(in, func(a, b audiocpp.ModelInfo) int {
		if d := rank(a) - rank(b); d != 0 {
			return d
		}
		return a.SizeMB - b.SizeMB
	})
	out := make([]string, len(in))
	for i, m := range in {
		out[i] = m.ID
	}
	return out
}

func (a audioCppSTT) Transcribe(ctx context.Context, model string, wav []byte, language string) (openaiapi.Transcript, error) {
	t, err := audiocpp.ServerFor(a.root).Transcribe(ctx, audiocpp.TranscribeRequest{Model: model, Audio: wav, Language: language})
	if err != nil {
		return openaiapi.Transcript{}, err
	}
	out := openaiapi.Transcript{Text: t.Text, Language: t.Language, Duration: t.Seconds}
	for _, s := range t.Segments {
		text := s.Text
		if s.Speaker != "" {
			text = s.Speaker + ": " + text
		}
		out.Segments = append(out.Segments, openaiapi.TranscriptSegment{Start: s.Start, End: s.End, Text: text})
	}
	return out, nil
}

func (a audioCppSTT) Refused(err error) bool { return errors.As(err, new(audiocpp.RequestError)) }
