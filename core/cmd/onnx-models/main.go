// Command onnx-models is a standalone mini server that lists and searches the
// ONNX TTS models of the sherpa-onnx `tts-models` release, live from GitHub.
// It is not part of tts-webui; it only reads pin.go to mark what is installable.
//
//	go run ./cmd/onnx-models -addr 127.0.0.1:8099
//	curl "http://127.0.0.1:8099/models?q=german&family=piper&max_mb=40"
package main

import (
	"flag"
	"fmt"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

func main() {
	src := modelcatalog.DefaultSource()
	addr := flag.String("addr", "127.0.0.1:8099", "listen address (loopback by default)")
	ttl := flag.Duration("ttl", time.Hour, "how long a fetched list is trusted")
	cache := flag.String("cache", defaultCache(), "cache file, \"\" for memory only")
	flag.StringVar(&src.Owner, "owner", src.Owner, "GitHub owner of the release")
	flag.StringVar(&src.Repo, "repo", src.Repo, "GitHub repository of the release")
	flag.StringVar(&src.Tag, "tag", src.Tag, "release tag whose assets are model archives")
	flag.Parse()
	src.Token = os.Getenv("GITHUB_TOKEN")

	srv := &modelcatalog.Server{
		Catalog: modelcatalog.New(src, *ttl, *cache),
		PinnedURLs: func() map[string]bool {
			m := map[string]bool{}
			for _, md := range onnx.Models() {
				m[md.Archive.URL] = true
			}
			return m
		},
	}
	fmt.Printf("onnx-models: %s on http://%s/ (cache %q)\n", src, *addr, *cache)
	log.Fatal(http.ListenAndServe(*addr, srv.Handler()))
}

func defaultCache() string {
	d, err := os.UserCacheDir()
	if err != nil {
		return ""
	}
	return filepath.Join(d, "tts-webui", "onnx-models-cache.json")
}
