package onnx

import (
	"net/http"
	"os"
	"path/filepath"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// CatalogPrefix is where the live model catalog answers on the control API: under
// Prefix, so the same loopback and token check covers it. Port 3000's routes relay
// it as /api/go-data/onnx/catalog/ (react_ui_backend/core_onnx.go).
const CatalogPrefix = Prefix + "catalog/"

// catalogTTL is how long a fetched list is trusted before the next request asks
// GitHub and Hugging Face again.
const catalogTTL = time.Hour

// CatalogServer is the live catalog of ONNX speech and audio models (see
// modelcatalog and cmd/onnx-models/README.md): every sherpa-onnx model release and
// Hugging Face's onnx-tagged audio models, each entry annotated with the engine it
// needs and whether this app can install and run it. The lists are cached under
// platforms/onnx/catalog/, so a restart (or no network) still has one. It reads
// GITHUB_TOKEN and HF_TOKEN (optional, they raise the rate limits).
func (p *Platform) CatalogServer() *modelcatalog.Server {
	cache := func(name string) string { return filepath.Join(p.Dir(), "catalog", name+".json") }
	srv := &modelcatalog.Server{
		Annotate: Annotate,
		PinnedURLs: func() map[string]bool {
			m := map[string]bool{}
			for _, md := range p.pinned() {
				m[md.Archive.URL] = true
			}
			return m
		},
	}
	for _, r := range modelcatalog.SherpaReleases {
		src := modelcatalog.SherpaSource(r.Tag)
		src.Token, src.HTTP = os.Getenv("GITHUB_TOKEN"), p.catalogClient()
		srv.Providers = append(srv.Providers, modelcatalog.New(src, catalogTTL, cache("sherpa-onnx-"+r.Tag)))
	}
	hf := modelcatalog.HFSource{Token: os.Getenv("HF_TOKEN"), HTTP: p.catalogClient()}
	srv.HF = &hf
	srv.Providers = append(srv.Providers, modelcatalog.NewHF(hf, catalogTTL, cache("huggingface-onnx")))
	return srv
}

// catalogClient is the platform's HTTP client (tests serve fakes through it), nil
// for the catalog's own default with a timeout.
func (p *Platform) catalogClient() *http.Client { return p.client }
