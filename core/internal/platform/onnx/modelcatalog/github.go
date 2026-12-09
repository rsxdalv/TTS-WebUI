package modelcatalog

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

// Source is a GitHub release whose assets are model files.
type Source struct {
	Owner, Repo, Tag string
	BaseURL          string // "" = https://api.github.com (tests point it elsewhere)
	Token            string // optional; lifts the 60 requests/hour anonymous limit
	HTTP             *http.Client
}

func (s Source) String() string { return "github:" + s.Owner + "/" + s.Repo + "@" + s.Tag }

// Releases of k2-fsa/sherpa-onnx that hold models, and what each is for. Read
// from the repository's release list on 2026-11-30. The asr-models release also
// carries the Silero VAD (taskOfAsset picks those out by name).
var SherpaReleases = []struct{ Tag, Task string }{
	{"tts-models", TaskTTS},
	{"asr-models", TaskSTT},
	{"speaker-segmentation-models", TaskSpeaker},
	{"speaker-recongition-models", TaskSpeaker}, // sic: the release is spelled so upstream
	{"punctuation-models", TaskPunctuation},
	{"speech-enhancement-models", TaskEnhancement},
	{"source-separation-models", TaskSeparation},
	{"kws-models", TaskKWS},
	{"audio-tagging-models", TaskTagging},
}

// SherpaSource is a sherpa-onnx release by tag.
func SherpaSource(tag string) Source {
	return Source{Owner: "k2-fsa", Repo: "sherpa-onnx", Tag: tag}
}

// DefaultSource is the sherpa-onnx `tts-models` release.
func DefaultSource() Source { return SherpaSource("tts-models") }

// Asset is the part of a GitHub release asset the catalog keeps.
type Asset struct {
	Name      string    `json:"name"`
	Size      int64     `json:"size"`
	Digest    string    `json:"digest"` // "sha256:<hex>", empty on older assets
	URL       string    `json:"browser_download_url"`
	Updated   time.Time `json:"updated_at"`
	Downloads int       `json:"download_count"`
}

type release struct {
	Assets []Asset `json:"assets"`
}

// the release API stops listing at this many assets (asr-models-qnn-binary has
// exactly that many): a list this long may be cut short.
const githubAssetCap = 1000

// New makes the catalog of one GitHub release. cacheFile may be "" (memory
// only). ttl is how long a fetched list is trusted before the next request asks
// GitHub again.
func New(src Source, ttl time.Duration, cacheFile string) *Catalog[Asset] {
	task := TaskOfTag(src.Tag)
	c := newCatalog(src.String(), ttl, cacheFile,
		func(ctx context.Context, etag string) ([]Asset, string, bool, string, error) {
			a, tag, nm, err := src.fetch(ctx, etag)
			warn := ""
			if len(a) >= githubAssetCap {
				warn = fmt.Sprintf("GitHub lists at most %d assets of a release; this one may have more", githubAssetCap)
			}
			return a, tag, nm, warn, err
		},
		func(assets []Asset) []Entry {
			var out []Entry
			for _, a := range assets {
				if !IsModelAsset(a.Name) {
					continue
				}
				e := ParseName(a.Name)
				e.Origin, e.Release = "sherpa-onnx", src.Tag
				e.Task = taskOfAsset(task, a.Name)
				e.Size = a.Size
				e.SizeMB = float64(a.Size) / (1 << 20)
				e.SHA256 = Checksum(src.Tag, a.Name, a.Digest)
				e.URL = a.URL
				e.Updated = a.Updated
				e.Downloads = a.Downloads
				out = append(out, e)
			}
			return out
		})
	// With no cache, the real source starts from the committed list: its date is old,
	// so the first request still asks GitHub, and keeps the list when it cannot.
	if c.snap == nil && src.BaseURL == "" && src.HTTP == nil && src.Owner == "k2-fsa" && src.Repo == "sherpa-onnx" {
		if items, at, ok := SnapshotAssets(src.Tag); ok {
			c.setSnap(items, "", at, "")
		}
	}
	return c
}

// fetch reads the release. One call returns every asset (up to the cap), so a
// refresh costs one API request, and a 304 for an unchanged release does not
// count against the rate limit.
func (s Source) fetch(ctx context.Context, etag string) (assets []Asset, newETag string, notModified bool, err error) {
	base := s.BaseURL
	if base == "" {
		base = "https://api.github.com"
	}
	url := fmt.Sprintf("%s/repos/%s/%s/releases/tags/%s", base, s.Owner, s.Repo, s.Tag)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, "", false, err
	}
	req.Header.Set("Accept", "application/vnd.github+json")
	req.Header.Set("User-Agent", "tts-webui-onnx-catalog")
	if s.Token != "" {
		req.Header.Set("Authorization", "Bearer "+s.Token)
	}
	if etag != "" {
		req.Header.Set("If-None-Match", etag)
	}
	hc := s.HTTP
	if hc == nil {
		hc = &http.Client{Timeout: 30 * time.Second}
	}
	resp, err := hc.Do(req)
	if err != nil {
		return nil, "", false, err
	}
	defer resp.Body.Close()
	switch {
	case resp.StatusCode == http.StatusNotModified:
		return nil, etag, true, nil
	case resp.StatusCode == http.StatusForbidden || resp.StatusCode == http.StatusTooManyRequests:
		if resp.Header.Get("X-RateLimit-Remaining") == "0" {
			reset := resp.Header.Get("X-RateLimit-Reset")
			if sec, perr := parseUnix(reset); perr == nil {
				reset = sec.Format(time.RFC3339)
			}
			return nil, "", false, fmt.Errorf("GitHub rate limit reached (resets %s); set GITHUB_TOKEN to raise it", reset)
		}
		fallthrough
	case resp.StatusCode != http.StatusOK:
		b, _ := io.ReadAll(io.LimitReader(resp.Body, 300))
		return nil, "", false, fmt.Errorf("GitHub %s: %s %s", url, resp.Status, strings.TrimSpace(string(b)))
	}
	var rel release
	if err := json.NewDecoder(resp.Body).Decode(&rel); err != nil {
		return nil, "", false, fmt.Errorf("reading the release: %w", err)
	}
	return rel.Assets, resp.Header.Get("ETag"), false, nil
}

func parseUnix(s string) (time.Time, error) {
	var n int64
	if _, err := fmt.Sscan(s, &n); err != nil {
		return time.Time{}, err
	}
	return time.Unix(n, 0).UTC(), nil
}
