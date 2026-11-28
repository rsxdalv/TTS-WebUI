package extcatalog

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/hfcache"
	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/appenv"
)

// Where model downloads go (#489). The first install of the uv platform asks, next to the
// GPU: leave the cache where it is, keep it inside the install, or use a folder.
// The values go to .env (what the engines and the Gradio host run with); platform.json
// only records which kind was chosen, so the Model Location page can say so.
const (
	cacheDefault       = "default"        // leave .env as it is (the home folder unless it says otherwise)
	cacheSelfContained = "self-contained" // <root>/data/model-cache
	cacheCustom        = "custom"         // model_cache_path
)

// cacheChoice is a validated model cache choice. The zero value is "not asked".
type cacheChoice struct {
	Kind string
	Base string // the folder that holds huggingface/ and torch/ (not for default)
}

func (s *Store) selfContainedCacheDir() string {
	return filepath.Join(s.opts.Root, "data", "model-cache")
}

// chooseModelCache reads model_cache and model_cache_path of an install request. Nothing given
// is fine: the cache is left alone and nothing is recorded.
func (s *Store) chooseModelCache(pl *plan, o *Obj) error {
	kind, path := o.Str("model_cache"), strings.TrimSpace(o.Str("model_cache_path"))
	if kind == "" {
		if path != "" {
			return invalidf("model_cache_path needs model_cache %q", cacheCustom)
		}
		return nil
	}
	need := false
	for _, p := range pl.Platforms {
		need = need || p == "uv"
	}
	if !need {
		return invalidf("model_cache is only for an install that installs the uv platform")
	}
	switch kind {
	case cacheDefault, cacheSelfContained:
		if path != "" {
			return invalidf("model_cache_path is only for model_cache %q", cacheCustom)
		}
		pl.Cache = cacheChoice{Kind: kind}
		if kind == cacheSelfContained {
			pl.Cache.Base = s.selfContainedCacheDir()
		}
	case cacheCustom:
		if path == "" || !filepath.IsAbs(path) {
			return invalidf("model_cache_path must be an absolute folder")
		}
		for _, r := range path {
			if r < 0x20 || r == 0x7f {
				return invalidf("model_cache_path contains a control character")
			}
		}
		if len(path) > 2000 {
			return invalidf("model_cache_path is too long")
		}
		pl.Cache = cacheChoice{Kind: cacheCustom, Base: filepath.Clean(path)}
	default:
		return invalidf("model_cache must be one of %s, %s, %s", cacheDefault, cacheSelfContained, cacheCustom)
	}
	return nil
}

// applyModelCache makes the folders and writes HF_HOME and TORCH_HOME into .env, keeping
// XDG_CACHE_HOME. HUGGINGFACE_HUB_CACHE wins over HF_HOME, so a value there is dropped (said
// out loud). Default writes nothing. It runs after the uv platform is installed.
func (s *Store) applyModelCache(c cacheChoice, emit func(string)) error {
	if c.Kind == "" || c.Kind == cacheDefault {
		return nil
	}
	hf, torch := filepath.Join(c.Base, "huggingface"), filepath.Join(c.Base, "torch")
	for _, d := range []string{hf, torch} {
		if err := os.MkdirAll(d, 0o755); err != nil {
			return fmt.Errorf("model cache folder: %w", err)
		}
	}
	cur, err := appenv.LoadModelLocations(s.opts.Root)
	if err != nil {
		return fmt.Errorf("reading .env: %w", err)
	}
	if cur.HuggingFaceHubCache != "" {
		emit("HUGGINGFACE_HUB_CACHE was " + cur.HuggingFaceHubCache + "; it takes precedence over HF_HOME, so it is cleared")
	}
	cur.HuggingFaceHubCache, cur.HFHome, cur.TorchHome = "", hf, torch
	if err := appenv.SaveModelLocations(s.opts.Root, cur); err != nil {
		return fmt.Errorf("writing .env: %w", err)
	}
	emit("Model downloads go to " + c.Base + " (HF_HOME and TORCH_HOME in .env; the app reads them when it starts)")
	return nil
}

// modelCacheInfo is what the page shows when it asks: where each kind would put the
// downloads, and what .env says already.
func (s *Store) modelCacheInfo() map[string]any {
	cur, _ := appenv.LoadModelLocations(s.opts.Root)
	set := cur.HuggingFaceHubCache != "" || cur.HFHome != "" || cur.TorchHome != ""
	return map[string]any{
		"default_dir":        hfcache.CacheDir(os.Environ(), s.opts.Root),
		"self_contained_dir": s.selfContainedCacheDir(),
		"already_set":        set,
		"current": map[string]string{"huggingface_hub_cache": cur.HuggingFaceHubCache, "hf_home": cur.HFHome,
			"torch_home": cur.TorchHome},
	}
}
