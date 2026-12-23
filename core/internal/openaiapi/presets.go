package openaiapi

// The global_preset model: a saved engine model with its settings, picked by the
// preset's name as the voice, for clients that can send only a model and a voice
// (Open WebUI, SillyTavern's OpenAI-compatible provider). The presets are the
// ones the settings page saves (PresetsFile). The request goes on as one for the
// preset's model, voice (params.voice) and params; its other fields are kept.

import (
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/httpjson"
)

// PresetModel is the model name that stands for a saved preset.
const PresetModel = "global_preset"

// rvcRefusal answers a request or preset that asks for a voice conversion after
// the speech. No engine does it, and leaving it out would give the wrong voice.
const rvcRefusal = "rvc_params (RVC voice conversion) is not supported by this API yet: remove it from the request or the preset"

// PresetsFile is where the presets of the install in root are saved.
func PresetsFile(root string) string {
	return filepath.Join(root, "data", "api", "presets", "global.json")
}

type preset struct {
	Model  string                     `json:"model"`
	Params map[string]json.RawMessage `json:"params"`
	RVC    json.RawMessage            `json:"rvc_params"`
}

// presets reads the file on every use, so a saved change applies at once. No file
// is no presets.
func (s *Server) presets() (map[string]json.RawMessage, error) {
	if s.opts.PresetsFile == "" {
		return nil, nil
	}
	b, err := os.ReadFile(s.opts.PresetsFile)
	if errors.Is(err, os.ErrNotExist) {
		return nil, nil
	}
	var doc struct {
		Presets map[string]json.RawMessage `json:"global_preset"`
	}
	if err == nil {
		err = json.Unmarshal(b, &doc)
	}
	if err != nil {
		s.opts.Logf("openaiapi: %s: %v", s.opts.PresetsFile, err)
		return nil, err
	}
	return doc.Presets, nil
}

// asked says whether an optional value was given: not missing, null, false, ""
// or {}.
func asked(v json.RawMessage) bool {
	var x any
	if json.Unmarshal(v, &x) != nil {
		return false
	}
	switch x := x.(type) {
	case nil:
		return false
	case bool:
		return x
	case string:
		return x != ""
	case map[string]any:
		return len(x) > 0
	}
	return true
}

// resolveSpeech gives the speech request to serve: a global_preset request becomes
// one for the preset's model. ok is false when the request was refused here.
func (s *Server) resolveSpeech(w http.ResponseWriter, body []byte) (resolved []byte, ok bool) {
	var doc map[string]json.RawMessage
	if json.Unmarshal(body, &doc) != nil {
		return body, true // not JSON: refused where the model is looked up
	}
	var params map[string]json.RawMessage
	if json.Unmarshal(doc["params"], &params) == nil && asked(params["rvc_params"]) {
		apiError(w, http.StatusNotImplemented, "invalid_request_error", rvcRefusal)
		return nil, false
	}
	var model string
	if json.Unmarshal(doc["model"], &model) != nil || model != PresetModel {
		return body, true
	}

	all, err := s.presets()
	if err != nil {
		apiError(w, http.StatusInternalServerError, "server_error", "the presets file cannot be read")
		return nil, false
	}
	var name string
	_ = json.Unmarshal(doc["voice"], &name)
	raw, found := all[name]
	if !found {
		msg := fmt.Sprintf("Preset %q not found, available presets: %s", name, strings.Join(slices.Sorted(maps.Keys(all)), ", "))
		if len(all) == 0 {
			msg = fmt.Sprintf("Preset %q not found: no presets are saved", name)
		}
		apiError(w, http.StatusBadRequest, "invalid_request_error", msg)
		return nil, false
	}
	var p preset
	if json.Unmarshal(raw, &p) != nil || p.Model == "" || p.Model == PresetModel {
		apiError(w, http.StatusBadRequest, "invalid_request_error",
			fmt.Sprintf("Preset %q cannot be used: it needs a \"model\", and \"params\" must be an object", name))
		return nil, false
	}
	if asked(p.RVC) || asked(p.Params["rvc_params"]) {
		apiError(w, http.StatusNotImplemented, "invalid_request_error", rvcRefusal)
		return nil, false
	}
	// The other name of Kokoro, which its engine does not register.
	if p.Model == "hexgrad/Kokoro-82M" {
		p.Model = "kokoro"
	}

	// The engine gets the preset's own voice, never the preset's name.
	delete(doc, "voice")
	var voice string
	if json.Unmarshal(p.Params["voice"], &voice) == nil && voice != "" {
		doc["voice"] = p.Params["voice"]
	}
	if p.Params == nil {
		p.Params = map[string]json.RawMessage{}
	}
	delete(p.Params, "voice")
	doc["model"], _ = json.Marshal(p.Model)
	doc["params"], _ = json.Marshal(p.Params)
	out, err := json.Marshal(doc)
	if err != nil {
		apiError(w, http.StatusBadRequest, "invalid_request_error", "the request is not valid JSON")
		return nil, false
	}
	return out, true
}

// hasPresets says whether global_preset has anything to offer.
func (s *Server) hasPresets() bool {
	all, err := s.presets()
	return err == nil && len(all) > 0
}

// presetVoices answers GET /v1/audio/voices/global_preset: the preset names, in
// the shape the engines use.
func (s *Server) presetVoices(w http.ResponseWriter) {
	all, err := s.presets()
	if err != nil {
		apiError(w, http.StatusInternalServerError, "server_error", "the presets file cannot be read")
		return
	}
	voices := []map[string]string{}
	for _, name := range slices.Sorted(maps.Keys(all)) {
		var p struct {
			Label string `json:"label"`
		}
		_ = json.Unmarshal(all[name], &p)
		if p.Label == "" {
			p.Label = name
		}
		voices = append(voices, map[string]string{"value": name, "label": p.Label})
	}
	httpjson.Write(w, http.StatusOK, map[string]any{"voices": voices})
}
