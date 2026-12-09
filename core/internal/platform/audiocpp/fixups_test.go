package audiocpp

import (
	"encoding/json"
	"path/filepath"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
)

func TestMiniMaxH3IsAGenerationModelStartedFromItsDiT(t *testing.T) {
	m, ok := ModelFor("audiocpp_minimax_h3_q4_k")
	if !ok {
		t.Fatal("not offered")
	}
	if m.serverTask() != "gen" || m.GGUF != "dit.gguf" || len(m.GGUFs) != 4 || m.GGUFs[0] != "dit.gguf" {
		t.Errorf("task %q, main %q, files %v", m.serverTask(), m.GGUF, m.GGUFs)
	}
}

func TestMioTTSBringsItsCodecAndNamesItToTheServer(t *testing.T) {
	m, ok := ModelFor("audiocpp_miotts_1_7b_q8_0")
	if !ok {
		t.Fatal("not offered")
	}
	rel := m.SessionFiles["miotts.codec_model_path"]
	if !strings.HasPrefix(rel, "codec/") || !contains(m.GGUFs, rel) || m.GGUFs[0] != m.GGUF {
		t.Fatalf("codec %q in %v", rel, m.GGUFs)
	}
	found := false
	for _, f := range m.Files {
		if f.Rel == rel {
			found = strings.HasPrefix(f.URL, "https://huggingface.co/") && len(f.SHA256) == 64 && f.Size > 100<<20
		}
	}
	if !found {
		t.Errorf("the codec is not downloaded: %+v", m.Files)
	}

	root, err := paths.New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	p := New(Options{Root: root})
	raw, err := p.config([]Model{m}, 1234)
	if err != nil {
		t.Fatal(err)
	}
	var conf struct {
		Models []struct {
			SessionOptions map[string]string `json:"session_options"`
		} `json:"models"`
	}
	if err := json.Unmarshal(raw, &conf); err != nil {
		t.Fatal(err)
	}
	want := filepath.ToSlash(filepath.Join(p.ModelDir(m), filepath.FromSlash(rel)))
	if got := conf.Models[0].SessionOptions["miotts.codec_model_path"]; got != want {
		t.Errorf("server gets %q, want %q in %s", got, want, raw)
	}
}
