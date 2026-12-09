package mcp

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"strings"
	"testing"
)

type onnxControl struct{ posted onnxSpeech }

func (c *onnxControl) GetJSON(_ context.Context, _ string, out any) error {
	return json.Unmarshal([]byte(`[
		{"package":"onnx:kokoro-en","name":"Kokoro","installed":true,"voices":11,"language":"en","shape":"speech","family":"kokoro"},
		{"package":"onnx:vits-x","name":"VITS","installed":true,"voices":0,"shape":"speech","languages":["en","lv"]},
		{"package":"onnx:pocket","name":"Pocket","installed":true,"voices":1,"shape":"speech","reference":true},
		{"package":"onnx:whisper","name":"Whisper","installed":true,"shape":"transcribe"}]`), out)
}

func (c *onnxControl) PostJSON(_ context.Context, _ string, body, out any) error {
	c.posted = body.(onnxSpeech)
	return json.Unmarshal([]byte(`{"audio":"`+base64.StdEncoding.EncodeToString([]byte("RIFFxxxxWAVE"))+`","seconds":1.5}`), out)
}

func TestONNXProvider(t *testing.T) {
	ctx, c := context.Background(), &onnxControl{}
	p := ONNXProvider(c)
	caps, err := p.List(ctx)
	if err != nil || len(caps) != 2 || caps[0].ID != "kokoro-en" || caps[0].Kind != "tts" || !caps[0].Ready {
		t.Fatalf("only the speech models that need no clip: %+v %v", caps, err)
	}
	for id, why := range map[string]string{"pocket": "reference", "whisper": "not a speech", "nope": "no model"} {
		if _, err := p.Describe(ctx, id); err == nil || !strings.Contains(err.Error(), why) {
			t.Errorf("%s: %v", id, err)
		}
	}
	d, err := p.Describe(ctx, "kokoro-en")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := checkRun(d, runArgs{ID: "onnx:kokoro-en", Prompt: "hi", Params: map[string]any{"speaker": 11.0}}); err == nil {
		t.Error("speaker 11 of 11 was accepted")
	}
	res, err := p.Run(ctx, "vits-x", RunRequest{Prompt: "hi", Params: map[string]any{"speaker": 3.0, "speed": 1.5, "language": "lv"}})
	if err != nil || string(res.WAV) != "RIFFxxxxWAVE" {
		t.Fatalf("%+v %v", res, err)
	}
	if w := (onnxSpeech{Package: "onnx:vits-x", Input: "hi", Voice: 3, Speed: 1.5, Language: "lv", Inline: true}); c.posted.Package != w.Package ||
		c.posted.Input != w.Input || c.posted.Voice != w.Voice || c.posted.Speed != w.Speed || c.posted.Language != w.Language || !c.posted.Inline || c.posted.Options != nil {
		t.Errorf("posted %+v", c.posted)
	}
}
