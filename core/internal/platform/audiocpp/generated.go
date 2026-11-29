package audiocpp

import (
	_ "embed"
	"encoding/json"
	"net/url"
	"strings"
)

// models.generated.json is written by core/cmd/audiocpp-models from audio.cpp's own
// model specs and the Hugging Face file listing at a fixed revision. Every URL, size
// and sha256 in it is a committed, reviewed line.
//
//go:embed models.generated.json
var generatedJSON []byte

type genDoc struct {
	Tag      string      `json:"audiocpp_tag"`
	Repo     string      `json:"hf_repo"`
	Revision string      `json:"hf_revision"`
	Families []genFamily `json:"families"`
}

type genFamily struct {
	Family      string       `json:"family"`
	Name        string       `json:"name"`
	Description string       `json:"description"`
	Status      string       `json:"status"`
	Modes       []string     `json:"modes"`
	Languages   []string     `json:"languages"`
	Voices      []string     `json:"voices"`
	License     string       `json:"license"`
	Commercial  string       `json:"commercial_use"`
	Source      string       `json:"weights_source"`
	Packages    []genPackage `json:"packages"`
}

type genPackage struct {
	ID    string    `json:"id"`
	Name  string    `json:"name"`
	GGUF  string    `json:"gguf"`
	Files []genFile `json:"files"`
	Offer bool      `json:"offer"`
}

type genFile struct {
	Rel    string `json:"rel"`
	Path   string `json:"path"`
	SHA256 string `json:"sha256"`
	Size   int64  `json:"size"`
}

// generatedModels are the packages the generated list offers, except those a
// hand-written model already stands for.
func generatedModels(hand []Model) []Model {
	var doc genDoc
	if err := json.Unmarshal(generatedJSON, &doc); err != nil {
		panic("audiocpp: models.generated.json: " + err.Error())
	}
	taken := map[string]bool{}
	for _, m := range hand {
		taken[m.Source] = true
	}
	base := "https://huggingface.co/" + doc.Repo + "/resolve/" + doc.Revision + "/"
	var out []Model
	for _, f := range doc.Families {
		for _, p := range f.Packages {
			if !p.Offer || taken[p.ID] || p.GGUF == "" {
				continue
			}
			m := Model{
				Package:      "audiocpp_" + p.ID,
				ID:           strings.ReplaceAll(p.ID, "_", "-"),
				Name:         p.Name + " (audio.cpp)",
				Family:       f.Family,
				Dir:          p.ID,
				GGUF:         p.GGUF,
				Voices:       f.Voices,
				License:      licenseLine(f),
				Description:  f.Description,
				Status:       f.Status,
				Languages:    f.Languages,
				Commercial:   f.Commercial,
				SampleRate:   0, // not in the spec: read from the first clip's header
				Mode:         "offline",
				Verified:     false,
				DefaultVoice: "",
			}
			if len(f.Voices) > 0 {
				m.DefaultVoice = f.Voices[0]
			}
			for _, md := range f.Modes {
				if md == "streaming" {
					m.Mode = "streaming"
				}
			}
			for _, fl := range p.Files {
				m.Files = append(m.Files, File{Rel: fl.Rel, URL: base + escapePath(fl.Path), SHA256: fl.SHA256, Size: fl.Size})
			}
			out = append(out, m)
		}
	}
	return out
}

func escapePath(p string) string {
	parts := strings.Split(p, "/")
	for i := range parts {
		parts[i] = url.PathEscape(parts[i])
	}
	return strings.Join(parts, "/")
}

func licenseLine(f genFamily) string {
	if f.License == "" {
		return "see audio.cpp's docs/model_licenses.md"
	}
	if f.Commercial == "" {
		return f.License
	}
	return f.License + " (commercial use: " + f.Commercial + ")"
}
