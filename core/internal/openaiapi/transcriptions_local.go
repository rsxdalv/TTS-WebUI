package openaiapi

// The other way POST /v1/audio/transcriptions is served: a transcriber that lives in this
// process (the audio.cpp models; any other backend can be added the same way). The model name
// picks it: an installed local model's id goes to that model; "whisper-1" or no model goes to
// the Whisper engine when there is one, else to the first installed local model.

import (
	"context"
	"encoding/binary"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
)

// Transcriber is an in-process speech-to-text backend.
type Transcriber interface {
	// Models are the ids that can transcribe now (installed), the default first.
	Models(ctx context.Context) []string
	// Transcribe takes a 16-bit PCM WAV. language is "" or what the client sent. An error for
	// which Refused answers true is the client's fault.
	Transcribe(ctx context.Context, model string, wav []byte, language string) (Transcript, error)
	Refused(err error) bool
}

// Transcript is what a Transcriber answers. Times are in seconds; Segments may be empty.
type Transcript struct {
	Text     string
	Language string
	Duration float64
	Segments []TranscriptSegment
}

// TranscriptSegment is a timed piece of a transcript.
type TranscriptSegment struct {
	Start, End float64
	Text       string
}

func (s *Server) localModels(ctx context.Context) []string {
	if s.opts.Transcriber == nil {
		return nil
	}
	return s.opts.Transcriber.Models(ctx)
}

// localModel is the local model that serves a request for the asked name: that model when it is
// installed; for "" and "whisper-1" the first one, when no Whisper engine is installed.
func localModel(asked string, installed []string, haveEngine bool) (string, bool) {
	asked = strings.TrimSpace(asked)
	if slices.Contains(installed, asked) {
		return asked, true
	}
	if !haveEngine && len(installed) > 0 && (asked == "" || asked == "whisper-1") {
		return installed[0], true
	}
	return "", false
}

// transcribeLocal runs a local model on the uploaded file.
func (s *Server) transcribeLocal(ctx context.Context, model string, f transcriptionForm) (sttResult, error) {
	wav := f.file
	if !isPCM16WAV(wav) {
		var err error
		if wav, err = s.toWAV(ctx, f); err != nil {
			return sttResult{}, err
		}
	}
	t, err := s.opts.Transcriber.Transcribe(ctx, model, wav, f.language)
	if err != nil {
		if s.opts.Transcriber.Refused(err) {
			return sttResult{}, &engineError{msg: err.Error()}
		}
		return sttResult{}, err
	}
	res := sttResult{Text: t.Text, Model: model, Language: t.Language, Duration: t.Duration}
	for _, g := range t.Segments {
		end := g.End
		res.Chunks = append(res.Chunks, sttChunk{Start: g.Start, End: &end, Text: g.Text})
	}
	return res, nil
}

// isPCM16WAV says whether the file is a 16-bit integer PCM WAV, which goes to a local model
// as it is.
func isPCM16WAV(b []byte) bool {
	if len(b) < 12 || string(b[:4]) != "RIFF" || string(b[8:12]) != "WAVE" {
		return false
	}
	for i := 12; i+8 <= len(b); {
		n := int(binary.LittleEndian.Uint32(b[i+4 : i+8]))
		if string(b[i:i+4]) == "fmt " {
			if n < 16 || i+24 > len(b) {
				return false
			}
			format := binary.LittleEndian.Uint16(b[i+8:])
			return binary.LittleEndian.Uint16(b[i+22:]) == 16 && (format == 1 || format == 0xFFFE)
		}
		if n < 0 || n > len(b) {
			return false
		}
		i += 8 + n + n&1
	}
	return false
}

// toWAV converts the upload (mp3, m4a, webm, other WAVs) to 16 kHz mono with ffmpeg. The
// input goes through a file: some containers cannot be read from a pipe.
func (s *Server) toWAV(ctx context.Context, f transcriptionForm) ([]byte, error) {
	exe := ""
	if s.opts.FFmpeg != nil {
		exe = s.opts.FFmpeg()
	}
	if exe == "" {
		return nil, &engineError{msg: "this model takes 16-bit PCM WAV; other formats need ffmpeg, which is not installed"}
	}
	dir, err := os.MkdirTemp("", "stt")
	if err != nil {
		return nil, err
	}
	defer os.RemoveAll(dir)
	in, out := filepath.Join(dir, "in"+strings.ToLower(filepath.Ext(f.filename))), filepath.Join(dir, "out.wav")
	if err := os.WriteFile(in, f.file, 0o600); err != nil {
		return nil, err
	}
	// -protocol_whitelist: an upload that is a playlist must not make ffmpeg open anything else.
	cmd := exec.CommandContext(ctx, exe, "-nostdin", "-v", "error", "-protocol_whitelist", "file", "-i", in,
		"-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", "-f", "wav", out)
	if err := cmd.Run(); err != nil {
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		return nil, &engineError{msg: "the audio file could not be decoded"}
	}
	b, err := os.ReadFile(out)
	if err != nil {
		return nil, fmt.Errorf("reading the converted audio: %w", err)
	}
	return b, nil
}
