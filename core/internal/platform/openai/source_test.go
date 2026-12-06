package openai

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
	"time"
)

// A clip says which page made it ("_source.page"), so the History can link back;
// a label no page owns leaves the field out.
func TestSavedClipNamesItsPage(t *testing.T) {
	root := t.TempDir()
	for label, want := range map[string]string{
		"assistant":                   "/assistant",
		"minimax":                     "/react/text-to-speech/minimax-tts",
		"openai_local":                "/openai",
		"onnx_kokoro":                 "/onnx",
		"audiocpp_vibe":               "/audiocpp",
		"audiocpp_proc_htdemucs_q8_0": "/audiocpp-process",
		"something_else":              "",
	} {
		s, _, err := SaveClip(root, time.Now(), label, "hello", "m", "v", testWav())
		if err != nil {
			t.Fatal(err)
		}
		b, err := os.ReadFile(filepath.Join(root, filepath.FromSlash(s.JSON)))
		if err != nil {
			t.Fatal(err)
		}
		var doc map[string]any
		if err := json.Unmarshal(b, &doc); err != nil {
			t.Fatalf("%s: %v", label, err)
		}
		src, has := doc["_source"].(map[string]any)
		if want == "" {
			if has {
				t.Fatalf("%s: unexpected _source %v", label, src)
			}
			continue
		}
		if !has || src["page"] != want {
			t.Fatalf("%s: _source = %v, want page %q", label, doc["_source"], want)
		}
		if doc["date"] == nil || doc["hash"] == nil {
			t.Fatalf("%s: the legacy fields are still there: %v", label, doc)
		}
	}
}
