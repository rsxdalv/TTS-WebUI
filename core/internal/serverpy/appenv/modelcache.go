package appenv

import (
	"encoding/json"
	"os"
	"path/filepath"
)

// LoadModelLocations is what .env, with .env.user on top of it, says about the
// four cache variables (empty when no line sets one). The process environment is
// not read: this is what the files say.
//
// Known limit: a save writes .env only. So the Model Location page shows a
// .env.user value, a save copies it into .env, and editing it on the page has no
// effect while .env.user sets it.
func LoadModelLocations(root string) (ModelLocations, error) {
	env, err := LoadEnv(root, []string{})
	if err != nil {
		return ModelLocations{}, err
	}
	get := func(name string) string {
		v, _ := lookupEnv(env, name, false)
		return v
	}
	return ModelLocations{
		HuggingFaceHubCache: get("HUGGINGFACE_HUB_CACHE"),
		HFHome:              get("HF_HOME"),
		TorchHome:           get("TORCH_HOME"),
		XDGCacheHome:        get("XDG_CACHE_HOME"),
	}, nil
}

// InstallChoice is the kind of model cache location the user chose when the uv
// platform was installed ("self-contained", "default" or "custom"), as the platform
// records it in platforms/uv/platform.json. Empty when nothing was recorded (an
// install that was made before the question, or one that has no uv platform).
func InstallChoice(root string) string {
	b, err := os.ReadFile(filepath.Join(root, "platforms", "uv", "platform.json"))
	if err != nil {
		return ""
	}
	var st struct {
		ModelCache string `json:"model_cache"`
	}
	if json.Unmarshal(b, &st) != nil {
		return ""
	}
	return st.ModelCache
}
