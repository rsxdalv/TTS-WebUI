package mcp

// transcribe_audio: speech to text through the same OpenAI-compatible API as the other speech
// tools, for a client that holds the audio itself (it is sent in the call; no path or address is
// taken). The Assistant does not use it: it transcribes clips by name with run_capability.

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"strings"

	sdk "github.com/modelcontextprotocol/go-sdk/mcp"
)

// maxUploadBytes is the audio file the API takes (OpenAI's own limit).
const maxUploadBytes = 25 << 20

type transcribeArgs struct {
	Audio    string `json:"audio_base64" jsonschema:"the audio file, base64 encoded: a WAV (other formats work when the app has ffmpeg), at most 25 MB"`
	Model    string `json:"model,omitempty" jsonschema:"an installed speech-to-text model id; the app's default if empty"`
	Language string `json:"language,omitempty" jsonschema:"the spoken language as an ISO 639 code such as en; detected or the model's default if empty"`
}

// Transcribe returns what is said in an audio file.
func (b *Backend) Transcribe(ctx context.Context, audio []byte, model, language string) (string, error) {
	var buf bytes.Buffer
	w := multipart.NewWriter(&buf)
	name := "audio"
	if len(audio) >= 12 && string(audio[:4]) == "RIFF" && string(audio[8:12]) == "WAVE" {
		name = "audio.wav"
	}
	part, err := w.CreateFormFile("file", name)
	if err != nil {
		return "", err
	}
	_, _ = part.Write(audio)
	if model == "" {
		model = "whisper-1" // the API's name for "the default"
	}
	_ = w.WriteField("model", model)
	if language != "" {
		_ = w.WriteField("language", language)
	}
	_ = w.Close()

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, b.base+"/audio/transcriptions", &buf)
	if err != nil {
		return "", errors.New("could not build the backend request")
	}
	req.Header.Set("Content-Type", w.FormDataContentType())
	if b.key != "" {
		req.Header.Set("Authorization", "Bearer "+b.key)
	}
	resp, err := b.hc.Do(req)
	if err != nil {
		if ctx.Err() != nil {
			return "", ctx.Err()
		}
		return "", errors.New("the backend is not reachable; is the OpenAI-compatible API running?")
	}
	defer resp.Body.Close()
	data, err := io.ReadAll(io.LimitReader(resp.Body, maxModelsBytes))
	if err != nil {
		return "", errors.New("reading the backend's answer failed")
	}
	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("the backend answered %d: %s", resp.StatusCode, snippet(data))
	}
	var out struct {
		Text *string `json:"text"`
	}
	if json.Unmarshal(data, &out) != nil || out.Text == nil {
		return "", errors.New("the backend answered 200 but not with a transcript")
	}
	return *out.Text, nil
}

func addTranscribeTool(s *sdk.Server, b *Backend, fail func(error) *sdk.CallToolResult) {
	sdk.AddTool(s, &sdk.Tool{
		Name:        "transcribe_audio",
		Description: "Speech to text. Returns what is said in the audio.",
		Annotations: readOnlyHints(),
	}, func(ctx context.Context, req *sdk.CallToolRequest, a transcribeArgs) (*sdk.CallToolResult, any, error) {
		raw := strings.TrimSpace(a.Audio)
		if i := strings.Index(raw, ","); strings.HasPrefix(raw, "data:") && i > 0 {
			raw = raw[i+1:]
		}
		if raw == "" {
			return fail(fmt.Errorf("audio_base64 is required")), nil, nil
		}
		if len(raw) > base64.StdEncoding.EncodedLen(maxUploadBytes) {
			return fail(fmt.Errorf("the audio is larger than %d MB", maxUploadBytes>>20)), nil, nil
		}
		if len(a.Model) > maxNameLen || len(a.Language) > 40 {
			return fail(fmt.Errorf("model or language is too long")), nil, nil
		}
		audio, err := base64.StdEncoding.DecodeString(raw)
		if err != nil {
			return fail(fmt.Errorf("audio_base64 is not base64")), nil, nil
		}
		stop := heartbeat(ctx, req, "transcribe_audio")
		heard, err := b.Transcribe(ctx, audio, a.Model, a.Language)
		stop()
		if err != nil {
			return fail(err), nil, nil
		}
		if heard = strings.TrimSpace(heard); heard == "" {
			heard = "(no words were heard)"
		}
		return text(clip(heard, maxTranscriptChars)), nil, nil
	})
}
