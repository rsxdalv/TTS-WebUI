package gradio

import (
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/react_ui_backend/jsjson"
)

// rvcAudio is the audio a request names: an extension page's audio input holds a local_cache_file ({__type, path}), the
// built-in page sends the address itself.
func rvcAudio(audio any) any {
	if o, ok := audio.(*jsjson.Object); ok && o.Get("__type") == "local_cache_file" {
		return o.Get("path")
	}
	return audio
}

// rvcAnswerStateNames: the engine's answer names its settings one way (f0up_key, index_path, ...) and the request another
// (pitch_up_key, index, ...). The built-in page translates the answer by hand when you use a history item's parameters; a
// page of the page format copies the metadata keys that are its own settings, so the answer says both. The engine's own
// keys stay as they are (the built-in page, the workflow graphs and the outputs gallery read them).
func rvcAnswerStateNames(out any) {
	o, ok := out.(*jsjson.Object)
	if !ok {
		return
	}
	m, ok := o.Get("metadata").(*jsjson.Object)
	if !ok {
		return
	}
	alias := func(to, from string, convert func(any) any) {
		if m.Has(from) && !m.Has(to) {
			v := m.Get(from)
			if convert != nil {
				v = convert(v)
			}
			m.Set(to, v)
		}
	}
	// the request names a file by its name without the extension: "voice" for voice.pth and voice.index
	cut := func(ext string) func(any) any {
		return func(v any) any {
			if s, ok := v.(string); ok {
				return strings.Replace(s, ext, "", 1)
			}
			return v
		}
	}
	alias("pitch_up_key", "f0up_key", nil)
	alias("pitch_collection_method", "f0method", nil)
	alias("index", "index_path", cut(".index"))
	alias("model", "model_path", cut(".pth"))
	alias("search_feature_ratio", "index_rate", nil)
	alias("filter_radius_pitch", "filter_radius", nil)
	alias("resample_sample_rate", "resample_sr", nil)
	alias("voice_envelope_normalizaiton", "rms_mix_rate", nil)
	alias("protect_breath_sounds", "protect", nil)
	alias("use_half_precision_model", "is_half", nil)
}
