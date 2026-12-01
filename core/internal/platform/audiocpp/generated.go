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
	Tasks       []string     `json:"tasks"`
	Reference   bool         `json:"reference"`
	RefText     string       `json:"reference_text"`
	Modes       []string     `json:"modes"`
	Languages   []string     `json:"languages"`
	Voices      []string     `json:"voices"`
	License     string       `json:"license"`
	Commercial  string       `json:"commercial_use"`
	Source      string       `json:"weights_source"`
	Packages    []genPackage `json:"packages"`
}

type genPackage struct {
	ID    string   `json:"id"`
	Name  string   `json:"name"`
	GGUF  string   `json:"gguf"`
	GGUFs []string `json:"ggufs"`
	// Repo and Revision are set when the package is not in the file's own repository:
	// its files are read from that repository at that commit.
	Repo     string    `json:"repo"`
	Revision string    `json:"revision"`
	Files    []genFile `json:"files"`
	Offer    bool      `json:"offer"`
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
	out, err := modelsFromJSON(generatedJSON, hand)
	if err != nil {
		panic("audiocpp: models.generated.json: " + err.Error())
	}
	return out
}

func modelsFromJSON(raw []byte, hand []Model) ([]Model, error) {
	var doc genDoc
	if err := json.Unmarshal(raw, &doc); err != nil {
		return nil, err
	}
	taken := map[string]bool{}
	for _, m := range hand {
		taken[m.Source] = true
	}
	var out []Model
	for _, f := range doc.Families {
		for _, p := range f.Packages {
			if !p.Offer || taken[p.ID] || p.GGUF == "" {
				continue
			}
			repo, rev := doc.Repo, doc.Revision
			if p.Repo != "" {
				repo, rev = p.Repo, p.Revision
			}
			base := "https://huggingface.co/" + repo + "/resolve/" + rev + "/"
			m := Model{
				Package:       "audiocpp_" + p.ID,
				ID:            strings.ReplaceAll(p.ID, "_", "-"),
				Name:          p.Name + " (audio.cpp)",
				Family:        f.Family,
				FamilyName:    f.Name,
				Dir:           p.ID,
				GGUF:          p.GGUF,
				GGUFs:         p.GGUFs,
				Voices:        f.Voices,
				License:       licenseLine(f),
				Description:   f.Description,
				Status:        f.Status,
				Clone:         f.Reference || hasTask(f.Tasks, "clone"),
				ReferenceText: f.RefText,
				Languages:     f.Languages,
				Commercial:    f.Commercial,
				SampleRate:    0, // not in the spec: read from the first clip's header
				Mode:          "offline",
				Verified:      false,
				DefaultVoice:  "",
			}
			if repo != doc.Repo {
				m.Repo = repo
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
	return out, nil
}

func hasTask(tasks []string, t string) bool {
	for _, x := range tasks {
		if x == t {
			return true
		}
	}
	return false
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
