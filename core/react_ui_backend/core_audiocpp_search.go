package react_ui_backend

// The audio.cpp searcher: every model audio.cpp knows, with its packages and tags, from the
// catalog compiled into the server (internal/platform/audiocpp/modelsearch). Read-only: it
// lists, filters and links to Hugging Face; installing a model is the Extensions page. It
// needs no platform and no control API.

import (
	"net/http"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/audiocpp/modelsearch"
)

const audioCppSearchPrefix = "/api/go-data/audiocpp-search"

func init() {
	RegisterClaim(Claim{
		Switch: "core-audiocpp-search",
		Patterns: []string{
			"GET " + audioCppSearchPrefix + "/models",
			"GET " + audioCppSearchPrefix + "/models/{family}",
			"GET " + audioCppSearchPrefix + "/facets",
		},
		Handler: func(Deps) http.Handler { return newAudioCppSearch() },
	})
}

func newAudioCppSearch() http.Handler {
	c, err := modelsearch.Embedded()
	if err != nil {
		panic("react_ui_backend: the embedded audio.cpp catalog: " + err.Error())
	}
	return http.StripPrefix(audioCppSearchPrefix, c.Handler(false))
}
