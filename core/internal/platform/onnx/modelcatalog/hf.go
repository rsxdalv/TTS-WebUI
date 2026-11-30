package modelcatalog

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// HFSource is Hugging Face's public model search, asked once per speech/audio
// pipeline for the models that carry the `onnx` tag, most downloaded first. No
// login is needed; a token (HF_TOKEN) only raises the rate limit.
type HFSource struct {
	BaseURL   string   // "" = https://huggingface.co
	Pipelines []string // pipeline tags to ask for; empty = all of HFPipelines
	Limit     int      // models per pipeline (0 = 1000, the API's maximum)
	Token     string
	HTTP      *http.Client
}

func (s HFSource) String() string { return "huggingface:onnx" }

func (s HFSource) base() string {
	if s.BaseURL != "" {
		return s.BaseURL
	}
	return "https://huggingface.co"
}

func (s HFSource) client() *http.Client {
	if s.HTTP != nil {
		return s.HTTP
	}
	return &http.Client{Timeout: 45 * time.Second}
}

// HFModel is the part of a Hugging Face model record the catalog keeps.
type HFModel struct {
	ID           string    `json:"id"`
	Likes        int       `json:"likes"`
	Downloads    int       `json:"downloads"`
	Tags         []string  `json:"tags"`
	PipelineTag  string    `json:"pipeline_tag"`
	Library      string    `json:"library_name"`
	LastModified time.Time `json:"lastModified"`
}

func (s HFSource) get(ctx context.Context, u string, out any) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return err
	}
	req.Header.Set("User-Agent", "tts-webui-onnx-catalog")
	if s.Token != "" {
		req.Header.Set("Authorization", "Bearer "+s.Token)
	}
	resp, err := s.client().Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		b, _ := io.ReadAll(io.LimitReader(resp.Body, 300))
		return fmt.Errorf("Hugging Face %s: %s %s", u, resp.Status, strings.TrimSpace(string(b)))
	}
	return json.NewDecoder(resp.Body).Decode(out)
}

// fetch asks once per pipeline. There is no cheap "unchanged" answer across
// several queries, so freshness is the ttl alone.
func (s HFSource) fetch(ctx context.Context, _ string) ([]HFModel, string, bool, string, error) {
	pipes := s.Pipelines
	if len(pipes) == 0 {
		for _, p := range HFPipelines {
			pipes = append(pipes, p.Tag)
		}
	}
	limit := s.Limit
	if limit <= 0 || limit > 1000 {
		limit = 1000
	}
	var all []HFModel
	warn := ""
	for _, p := range pipes {
		q := url.Values{}
		q.Set("filter", "onnx")
		q.Set("pipeline_tag", p)
		q.Set("sort", "downloads")
		q.Set("direction", "-1")
		q.Set("limit", fmt.Sprint(limit))
		for _, f := range []string{"downloads", "likes", "tags", "pipeline_tag", "library_name", "lastModified"} {
			q.Add("expand[]", f)
		}
		var page []HFModel
		if err := s.get(ctx, s.base()+"/api/models?"+q.Encode(), &page); err != nil {
			return nil, "", false, "", err
		}
		if len(page) >= limit {
			warn = fmt.Sprintf("only the %d most downloaded models of a pipeline are listed", limit)
		}
		all = append(all, page...)
	}
	return all, "", false, warn, nil
}

// NewHF makes the catalog of Hugging Face's ONNX speech and audio models.
func NewHF(src HFSource, ttl time.Duration, cacheFile string) *Catalog[HFModel] {
	return newCatalog(src.String(), ttl, cacheFile, src.fetch, func(ms []HFModel) []Entry {
		var out []Entry
		for _, m := range ms {
			out = append(out, hfEntry(m))
		}
		return uniq(out)
	})
}

var langCodes = func() map[string]bool {
	m := map[string]bool{}
	for _, c := range languageNames {
		m[c] = true
	}
	return m
}()

// tags that say nothing a person filters by
func noiseTag(t string) bool {
	return t == "onnx" || strings.HasPrefix(t, "region:") || strings.HasPrefix(t, "license:") ||
		strings.HasPrefix(t, "arxiv:") || t == "endpoints_compatible" || t == "safetensors" || t == "pytorch"
}

func hfEntry(m HFModel) Entry {
	org, _, _ := strings.Cut(m.ID, "/")
	e := Entry{
		Name: m.ID, Origin: "huggingface", Task: hfTask(m.PipelineTag),
		Kind: m.Library, Family: strings.ToLower(org),
		URL: "https://huggingface.co/" + m.ID, Updated: m.LastModified,
		Downloads: m.Downloads, Likes: m.Likes,
	}
	for _, t := range m.Tags {
		switch {
		case strings.HasPrefix(t, "license:"):
			e.License = strings.TrimPrefix(t, "license:")
		case e.Language == "" && len(t) == 2 && langCodes[t]:
			e.Language = t
		}
		if !noiseTag(t) {
			e.Tags = append(e.Tags, t)
		}
	}
	for _, p := range []string{"int8", "fp16", "fp32", "q4", "q8"} {
		if strings.Contains(strings.ToLower(m.ID), p) {
			e.Precision = p
			break
		}
	}
	return e
}

// File is one file of a Hugging Face repo.
type File struct {
	Path   string `json:"path"`
	Size   int64  `json:"size"`
	SHA256 string `json:"sha256,omitempty"` // of the content, for large (LFS) files; small ones have none
}

// Files lists the files of a repo with their sizes and checksums: one request.
// A repo's size is the sum, which the model list cannot show.
func (s HFSource) Files(ctx context.Context, repo string) ([]File, error) {
	if strings.Count(repo, "/") != 1 || strings.ContainsAny(repo, "?#\\ ") || strings.Contains(repo, "..") {
		return nil, fmt.Errorf("not a repo id: %q", repo)
	}
	var tree []struct {
		Type string `json:"type"`
		Path string `json:"path"`
		Size int64  `json:"size"`
		LFS  *struct {
			OID string `json:"oid"`
		} `json:"lfs"`
	}
	if err := s.get(ctx, s.base()+"/api/models/"+repo+"/tree/main?recursive=true", &tree); err != nil {
		return nil, err
	}
	var out []File
	for _, t := range tree {
		if t.Type != "file" {
			continue
		}
		f := File{Path: t.Path, Size: t.Size}
		if t.LFS != nil {
			f.SHA256 = t.LFS.OID
		}
		out = append(out, f)
	}
	return out, nil
}
