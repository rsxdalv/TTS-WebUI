// Command onnx-models is a standalone mini server that lists and searches ONNX
// speech and audio models, live, from two public sources:
//
//   - the sherpa-onnx GitHub releases (tts-models, asr-models, ...): one file
//     per model, with size and sha256;
//   - Hugging Face's model search, filtered to the onnx tag: repos, with
//     license, downloads and likes (and /files for a repo's files and checksums).
//
// It is not part of tts-webui; it reads the app's onnx package to say, per model,
// which engine it needs and whether the app can install and run it.
//
//	go run ./cmd/onnx-models -addr 127.0.0.1:8099
//	curl "http://127.0.0.1:8099/models?task=stt&q=whisper"
package main

import (
	"context"
	"flag"
	"fmt"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

func main() {
	addr := flag.String("addr", "127.0.0.1:8099", "listen address (loopback by default)")
	ttl := flag.Duration("ttl", time.Hour, "how long a fetched list is trusted")
	cacheDir := flag.String("cache-dir", defaultCache(), "folder for the cached lists, \"\" for memory only")
	releases := flag.String("releases", allTags(), "comma separated sherpa-onnx release tags to list (\"\" = none)")
	noHF := flag.Bool("no-hf", false, "do not ask Hugging Face")
	hfLimit := flag.Int("hf-limit", 1000, "Hugging Face: models per pipeline (most downloaded first, at most 1000)")
	snapshot := flag.String("snapshot", "", "write the committed copy of the release lists into this folder and exit")
	flag.Parse()

	if *snapshot != "" {
		if err := modelcatalog.WriteSnapshot(context.Background(), *snapshot, os.Getenv("GITHUB_TOKEN"), log.Printf); err != nil {
			log.Fatal(err)
		}
		return
	}

	cache := func(name string) string {
		if *cacheDir == "" {
			return ""
		}
		return filepath.Join(*cacheDir, name+".json")
	}
	srv := &modelcatalog.Server{
		Annotate: onnx.Annotate, // the engine a model needs, and whether this app can run it
		PinnedURLs: func() map[string]bool {
			m := map[string]bool{}
			for _, md := range onnx.Models() {
				m[md.Archive.URL] = true
			}
			return m
		},
	}
	for _, tag := range strings.Split(*releases, ",") {
		if tag = strings.TrimSpace(tag); tag != "" {
			src := modelcatalog.SherpaSource(tag)
			src.Token = os.Getenv("GITHUB_TOKEN")
			srv.Providers = append(srv.Providers, modelcatalog.New(src, *ttl, cache("sherpa-onnx-"+tag)))
		}
	}
	if !*noHF {
		hf := modelcatalog.HFSource{Limit: *hfLimit, Token: os.Getenv("HF_TOKEN")}
		srv.HF = &hf
		srv.Providers = append(srv.Providers, modelcatalog.NewHF(hf, *ttl, cache("huggingface-onnx")))
	}
	fmt.Printf("onnx-models: %d sources on http://%s/ (cache %q)\n", len(srv.Providers), *addr, *cacheDir)
	log.Fatal(http.ListenAndServe(*addr, srv.Handler()))
}

func allTags() string {
	var t []string
	for _, r := range modelcatalog.SherpaReleases {
		t = append(t, r.Tag)
	}
	return strings.Join(t, ",")
}

func defaultCache() string {
	d, err := os.UserCacheDir()
	if err != nil {
		return ""
	}
	return filepath.Join(d, "tts-webui", "onnx-models")
}
