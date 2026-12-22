package modelcatalog

import (
	"bufio"
	"context"
	"crypto/sha256"
	"embed"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

// The committed copy of the sherpa-onnx release lists: what the catalog starts
// from when it has no cache, and what it keeps showing where api.github.com
// cannot be asked (a rate limit, no access). Regenerate it with
//
//	go run ./cmd/onnx-models -snapshot internal/platform/onnx/modelcatalog/snapshot
//
// checksums.json holds the sha256 of the assets GitHub lists no digest for, read
// from each release's checksum.txt, and hashed from the download where that has
// none either (the speaker segmentation models, one vocoder). GitHub's digest
// wins where there is one: checksum.txt was stale for some assets that have both
// (2026-12-08).
//
//go:embed snapshot
var snapshotFS embed.FS

// VocoderRelease holds the vocoders some speech models need as a second file. It
// is not listed in the catalog (SherpaReleases), only snapshotted.
const VocoderRelease = "vocoder-models"

// ReleaseURL is the download address of an asset of a sherpa-onnx release.
func ReleaseURL(tag, name string) string {
	return "https://github.com/k2-fsa/sherpa-onnx/releases/download/" + tag + "/" + name
}

type snapshotAsset struct {
	Name   string `json:"name"`
	Size   int64  `json:"size"`
	Digest string `json:"digest,omitempty"`
}

type snapshotFile struct {
	Tag       string          `json:"tag"`
	FetchedAt time.Time       `json:"fetched_at"`
	Assets    []snapshotAsset `json:"assets"`
}

// extraChecksums is checksums.json: "<tag>/<name>" to sha256.
var extraChecksums = func() map[string]string {
	m := map[string]string{}
	if b, err := snapshotFS.ReadFile("snapshot/checksums.json"); err == nil {
		_ = json.Unmarshal(b, &m)
	}
	return m
}()

// Checksum is the sha256 to check a release asset against: the digest GitHub
// lists ("sha256:<hex>"), else the committed one; "" when neither knows it.
func Checksum(tag, name, digest string) string {
	if d := strings.TrimPrefix(digest, "sha256:"); d != "" {
		return d
	}
	return extraChecksums[tag+"/"+name]
}

// SnapshotAssets is the committed list of one release.
func SnapshotAssets(tag string) ([]Asset, time.Time, bool) {
	b, err := snapshotFS.ReadFile("snapshot/" + tag + ".json")
	if err != nil {
		return nil, time.Time{}, false
	}
	var f snapshotFile
	if json.Unmarshal(b, &f) != nil {
		return nil, time.Time{}, false
	}
	out := make([]Asset, len(f.Assets))
	for i, a := range f.Assets {
		out[i] = Asset{Name: a.Name, Size: a.Size, Digest: a.Digest, URL: ReleaseURL(tag, a.Name), Updated: f.FetchedAt}
	}
	return out, f.FetchedAt, true
}

// WriteSnapshot reads every model release from GitHub (token may be "") and its
// checksum.txt, and writes the files of the snapshot folder. A checksum already in
// that folder is kept for an asset of the same size, so a refresh downloads only
// what neither GitHub nor checksum.txt nor the folder knows.
func WriteSnapshot(ctx context.Context, dir, token string, logf func(string, ...any)) error {
	var tags []string
	for _, r := range SherpaReleases {
		tags = append(tags, r.Tag)
	}
	tags = append(tags, VocoderRelease)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	known := knownChecksums(dir, tags)
	extra := map[string]string{}
	for _, tag := range tags {
		src := SherpaSource(tag)
		src.Token = token
		assets, _, _, err := src.fetch(ctx, "")
		if err != nil {
			return err
		}
		sums, err := releaseChecksums(ctx, tag)
		if err != nil {
			return err
		}
		f := snapshotFile{Tag: tag, FetchedAt: time.Now().UTC().Truncate(time.Second)}
		for _, a := range assets {
			if !IsModelAsset(a.Name) {
				continue
			}
			f.Assets = append(f.Assets, snapshotAsset{Name: a.Name, Size: a.Size, Digest: a.Digest})
			if a.Digest == "" {
				s := sums[a.Name]
				if s == "" {
					s = known[assetKey{tag + "/" + a.Name, a.Size}]
				}
				if s == "" {
					// this trusts what GitHub serves on the day the snapshot is made
					logf("%s/%s: no digest and not in checksum.txt: hashing the download", tag, a.Name)
					if s, err = hashAsset(ctx, tag, a.Name); err != nil {
						return err
					}
				}
				extra[tag+"/"+a.Name] = s
			}
		}
		sort.Slice(f.Assets, func(i, j int) bool { return f.Assets[i].Name < f.Assets[j].Name })
		if err := writeSnapshotFile(filepath.Join(dir, tag+".json"), f); err != nil {
			return err
		}
		logf("%s: %d model assets", tag, len(f.Assets))
	}
	b, err := json.MarshalIndent(extra, "", " ")
	if err != nil {
		return err
	}
	logf("checksums.json: %d", len(extra))
	return os.WriteFile(filepath.Join(dir, "checksums.json"), append(b, '\n'), 0o644)
}

// assetKey is an asset as a snapshot folder knows it: "<tag>/<name>" and its size.
type assetKey struct {
	name string
	size int64
}

// knownChecksums are the checksums.json rows of a snapshot folder whose asset it
// lists, by name and size.
func knownChecksums(dir string, tags []string) map[assetKey]string {
	sums := map[string]string{}
	if b, err := os.ReadFile(filepath.Join(dir, "checksums.json")); err == nil {
		_ = json.Unmarshal(b, &sums)
	}
	out := map[assetKey]string{}
	for _, tag := range tags {
		b, err := os.ReadFile(filepath.Join(dir, tag+".json"))
		if err != nil {
			continue
		}
		var f snapshotFile
		if json.Unmarshal(b, &f) != nil {
			continue
		}
		for _, a := range f.Assets {
			if s := sums[tag+"/"+a.Name]; s != "" {
				out[assetKey{tag + "/" + a.Name, a.Size}] = s
			}
		}
	}
	return out
}

// hashAsset streams an asset through sha256 without storing it.
func hashAsset(ctx context.Context, tag, name string) (string, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, ReleaseURL(tag, name), nil)
	if err != nil {
		return "", err
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("%s/%s: %s", tag, name, resp.Status)
	}
	h := sha256.New()
	if _, err := io.Copy(h, resp.Body); err != nil {
		return "", err
	}
	return hex.EncodeToString(h.Sum(nil)), nil
}

// writeSnapshotFile writes one asset per line, so a refresh reads as a diff.
func writeSnapshotFile(path string, f snapshotFile) error {
	var sb strings.Builder
	at, _ := json.Marshal(f.FetchedAt)
	fmt.Fprintf(&sb, "{\"tag\":%q,\"fetched_at\":%s,\"assets\":[\n", f.Tag, at)
	for i, a := range f.Assets {
		b, err := json.Marshal(a)
		if err != nil {
			return err
		}
		sb.Write(b)
		if i < len(f.Assets)-1 {
			sb.WriteByte(',')
		}
		sb.WriteByte('\n')
	}
	sb.WriteString("]}\n")
	return os.WriteFile(path, []byte(sb.String()), 0o644)
}

// releaseChecksums reads a release's checksum.txt (name, tab, sha256); a release
// without one gives an empty map.
func releaseChecksums(ctx context.Context, tag string) (map[string]string, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, ReleaseURL(tag, "checksum.txt"), nil)
	if err != nil {
		return nil, err
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	out := map[string]string{}
	if resp.StatusCode == http.StatusNotFound {
		return out, nil
	}
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("%s checksum.txt: %s", tag, resp.Status)
	}
	sc := bufio.NewScanner(io.LimitReader(resp.Body, 4<<20))
	for sc.Scan() {
		if p := strings.Fields(sc.Text()); len(p) == 2 && len(p[1]) == 64 {
			out[p[0]] = strings.ToLower(p[1])
		}
	}
	return out, sc.Err()
}
