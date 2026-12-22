package react_ui_backend

// Assistant tab: a chat with an LLM that works with this app's own MCP server
// (list_models, generate_speech), run inside the UI. The loop, the providers
// and the stream format live in core/internal/assistant; this file is the HTTP
// side and the settings. See documentation/core-rewrite/ASSISTANT.md.
//
//	GET  /api/go-data/assistant/settings   what is set (no key ever comes out) and whether the chat is ready
//	PUT  /api/go-data/assistant/settings   provider, models, endpoint, keys (write only), step limit
//	POST /api/go-data/assistant/test       lists the models the saved settings can reach (a key check)
//	POST /api/go-data/assistant/chat       one turn; answers an AI SDK UI message stream (SSE)
//	GET  /api/go-data/assistant/audio/{id} a clip the assistant generated
//	POST /api/go-data/assistant/audio/{id}/save  copies a clip into the Outputs history
//
// The settings are the section "assistant" of config.json, saved through the
// core like the OpenAI TTS API's (core_openai_api.go). Keys go in with PUT and
// never come out. Every route answers only the machine TTS WebUI runs on: the
// keys cost money and the tools generate audio.

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/rsxdalv/TTS-WebUI/core/internal/assistant"
	"github.com/rsxdalv/TTS-WebUI/core/internal/mcp"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/openai"
	"github.com/rsxdalv/TTS-WebUI/core/react_ui_backend/extui"
)

func init() {
	RegisterClaim(Claim{
		Switch: "core-assistant",
		Patterns: []string{
			"GET /api/go-data/assistant/settings",
			"PUT /api/go-data/assistant/settings",
			"POST /api/go-data/assistant/test",
			"POST /api/go-data/assistant/chat",
			"GET /api/go-data/assistant/audio/{id}",
			"POST /api/go-data/assistant/audio/{id}/save",
		},
		LocalOnly: []string{"PUT /api/go-data/assistant/settings"},
		Handler:   func(d Deps) http.Handler { return newAssistantAPI(d) },
	})
}

const (
	assistantSection         = "assistant"
	defaultAnthropicModel    = "claude-haiku-5-5"
	defaultOpenAIBase        = "https://api.openai.com/v1"
	envAssistantAnthropicKey = "TTS_ASSISTANT_ANTHROPIC_KEY"
	envAssistantOpenAIKey    = "TTS_ASSISTANT_OPENAI_KEY"
	maxChatBody              = 4 << 20
)

// assistantConfig is the saved section with defaults filled in.
type assistantConfig struct {
	// Provider is the API type: "openai" (any OpenAI-compatible endpoint, the default)
	// or "anthropic" (the Anthropic Messages API, or a server that speaks it).
	// The presets (OpenAI, Anthropic, OpenRouter, LM Studio, Ollama) are only
	// addresses the settings page fills in; nothing here knows them.
	Provider       string
	AnthropicBase  string
	AnthropicModel string
	AnthropicKey   string
	OpenAIBase     string
	OpenAIModel    string
	OpenAIKey      string
	MaxSteps       int
	// SaveToHistory saves every generated clip in the Outputs history.
	SaveToHistory bool
	// AITitles lets the model name a new chat, in its first answer (no extra request).
	AITitles bool
}

func assistantConfigOf(section map[string]json.RawMessage) assistantConfig {
	c := assistantConfig{Provider: "openai", AnthropicBase: assistant.AnthropicBase, AnthropicModel: defaultAnthropicModel, OpenAIBase: defaultOpenAIBase, MaxSteps: assistant.DefaultMaxSteps}
	str := func(k string) (string, bool) {
		var s string
		if json.Unmarshal(section[k], &s) == nil {
			return strings.TrimSpace(s), true
		}
		return "", false
	}
	if s, ok := str("provider"); ok && (s == "anthropic" || s == "openai" || s == "demo") {
		c.Provider = s
	}
	if s, ok := str("anthropic_base_url"); ok && s != "" {
		c.AnthropicBase = s
	}
	if s, ok := str("anthropic_model"); ok && s != "" {
		c.AnthropicModel = s
	}
	c.AnthropicKey, _ = str("anthropic_api_key")
	if s, ok := str("openai_base_url"); ok && s != "" {
		c.OpenAIBase = s
	}
	c.OpenAIModel, _ = str("openai_model")
	c.OpenAIKey, _ = str("openai_api_key")
	_ = json.Unmarshal(section["save_to_history"], &c.SaveToHistory)
	_ = json.Unmarshal(section["ai_titles"], &c.AITitles)
	var f float64
	if json.Unmarshal(section["max_steps"], &f) == nil && f >= 1 && f <= assistant.MaxStepsLimit {
		c.MaxSteps = int(f)
	}
	return c
}

type assistantView struct {
	Provider            string `json:"provider"`
	AnthropicBaseURL    string `json:"anthropic_base_url"`
	AnthropicModel      string `json:"anthropic_model"`
	OpenAIBaseURL       string `json:"openai_base_url"`
	OpenAIModel         string `json:"openai_model"`
	MaxSteps            int    `json:"max_steps"`
	SaveToHistory       bool   `json:"save_to_history"`
	AITitles            bool   `json:"ai_titles"`
	AnthropicKeySet     bool   `json:"anthropic_key_set"`
	AnthropicKeyFromEnv bool   `json:"anthropic_key_from_env"`
	OpenAIKeySet        bool   `json:"openai_key_set"`
	OpenAIKeyFromEnv    bool   `json:"openai_key_from_env"`
	// Ready: the chat can run with these settings. Problem says what is missing.
	Ready   bool   `json:"ready"`
	Problem string `json:"problem,omitempty"`
	// Speech: the OpenAI-compatible TTS API the tools call (the OpenAI TTS API extension).
	SpeechRunning bool   `json:"speech_running"`
	SpeechBaseURL string `json:"speech_base_url"`
}

type assistantAPI struct {
	d      Deps
	api    *openAIAPI // the TTS API's helpers: address, key, probe
	lookup func(string) string
}

func newAssistantAPI(d Deps) http.Handler {
	lookup := d.Lookup
	if lookup == nil {
		lookup = func(string) string { return "" }
	}
	return &assistantAPI{d: d, api: newOpenAIAPI(d).(*openAIAPI), lookup: lookup}
}

func (a *assistantAPI) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if !thisMachine(r) {
		writeAPIError(w, http.StatusForbidden, "the assistant can be used only from the machine TTS WebUI runs on")
		return
	}
	path := r.URL.Path
	switch {
	case r.Method == http.MethodGet && path == "/api/go-data/assistant/settings":
		a.get(w, r)
	case r.Method == http.MethodPut && path == "/api/go-data/assistant/settings":
		a.put(w, r)
	case r.Method == http.MethodPost && path == "/api/go-data/assistant/test":
		a.test(w, r)
	case r.Method == http.MethodPost && path == "/api/go-data/assistant/chat":
		a.chat(w, r)
	case r.Method == http.MethodPost && strings.HasPrefix(path, "/api/go-data/assistant/audio/") && strings.HasSuffix(path, "/save"):
		a.saveClip(w, r)
	case r.Method == http.MethodGet && strings.HasPrefix(path, "/api/go-data/assistant/audio/"):
		a.audio(w, r)
	default:
		http.NotFound(w, r)
	}
}

func (a *assistantAPI) store() *assistant.AudioStore {
	return &assistant.AudioStore{Dir: filepath.Join(a.d.Root, "data", "assistant", "audio"), Keep: 100}
}

// keys are the effective keys: the environment, then the saved ones. The
// OpenAI key of the TTS API (OPENAI_API_KEY) is deliberately not used here: it
// protects the local TTS server and must never go to a remote LLM.
func (a *assistantAPI) keys(c assistantConfig) (anthropicKey, openaiKey string, aEnv, oEnv bool) {
	anthropicKey, openaiKey = c.AnthropicKey, c.OpenAIKey
	if k := strings.TrimSpace(a.lookup(envAssistantAnthropicKey)); k != "" {
		anthropicKey, aEnv = k, true
	}
	if k := strings.TrimSpace(a.lookup(envAssistantOpenAIKey)); k != "" {
		openaiKey, oEnv = k, true
	}
	return
}

// provider builds the LLM client of the saved settings, or says what is missing.
// needModel is false for the connection test, which lists the models and so
// must work before one is chosen.
func (a *assistantAPI) provider(c assistantConfig, needModel bool) (assistant.Provider, string) {
	ak, ok, _, _ := a.keys(c)
	switch c.Provider {
	case "demo":
		// No model, no key, no network: the mirror (see provider_demo.go).
		return &assistant.Demo{Delay: assistant.DemoDelay}, ""
	case "anthropic":
		base, err := assistant.ValidateBaseURL(c.AnthropicBase)
		if err != nil {
			return nil, "the Anthropic-compatible endpoint URL is not valid: " + err.Error()
		}
		official := assistant.IsAnthropicHost(base)
		if official && ak == "" {
			return nil, "no Anthropic API key is set"
		}
		if needModel && c.AnthropicModel == "" {
			return nil, "no model is set for the Anthropic-compatible endpoint"
		}
		return &assistant.Anthropic{BaseURL: base, APIKey: ak, Model: c.AnthropicModel, KeyOptional: !official}, ""
	default:
		base, err := assistant.ValidateBaseURL(c.OpenAIBase)
		if err != nil {
			return nil, "the endpoint URL is not valid: " + err.Error()
		}
		if needModel && c.OpenAIModel == "" {
			return nil, "no model is set for the OpenAI-compatible endpoint"
		}
		return &assistant.OpenAI{BaseURL: base, APIKey: ok, Model: c.OpenAIModel}, ""
	}
}

func (a *assistantAPI) section(w http.ResponseWriter, r *http.Request) (map[string]json.RawMessage, bool) {
	section, err := loadNamedSection(r.Context(), a.d.Core, assistantSection)
	if err != nil {
		coreError(w, err)
		return nil, false
	}
	return section, true
}

func (a *assistantAPI) view(ctx context.Context, c assistantConfig) assistantView {
	_, _, aEnv, oEnv := a.keys(c)
	v := assistantView{
		Provider: c.Provider, AnthropicBaseURL: c.AnthropicBase, AnthropicModel: c.AnthropicModel, OpenAIBaseURL: c.OpenAIBase, OpenAIModel: c.OpenAIModel,
		MaxSteps: c.MaxSteps, SaveToHistory: c.SaveToHistory, AITitles: c.AITitles,
		AnthropicKeySet: c.AnthropicKey != "", AnthropicKeyFromEnv: aEnv,
		OpenAIKeySet: c.OpenAIKey != "", OpenAIKeyFromEnv: oEnv,
	}
	_, problem := a.provider(c, true)
	v.Ready, v.Problem = problem == "", problem
	if section, err := loadNamedSection(ctx, a.d.Core, apiSection); err == nil {
		tts := apiConfigOf(section)
		v.SpeechBaseURL = "http://" + tts.dial() + "/v1"
		v.SpeechRunning = a.api.probe(ctx, tts)
	}
	return v
}

func (a *assistantAPI) get(w http.ResponseWriter, r *http.Request) {
	section, ok := a.section(w, r)
	if !ok {
		return
	}
	writeJSONStatus(w, http.StatusOK, a.view(r.Context(), assistantConfigOf(section)))
}

type assistantPut struct {
	Provider         *string         `json:"provider"`
	AnthropicBaseURL *string         `json:"anthropic_base_url"`
	AnthropicModel   *string         `json:"anthropic_model"`
	OpenAIBaseURL    *string         `json:"openai_base_url"`
	OpenAIModel      *string         `json:"openai_model"`
	MaxSteps         *int            `json:"max_steps"`
	SaveToHistory    *bool           `json:"save_to_history"`
	AITitles         *bool           `json:"ai_titles"`
	AnthropicAPIKey  json.RawMessage `json:"anthropic_api_key"` // null removes, a string sets
	OpenAIAPIKey     json.RawMessage `json:"openai_api_key"`
}

func shortLine(s string, max int) bool { return len(s) <= max && !badText(s) }

func (a *assistantAPI) put(w http.ResponseWriter, r *http.Request) {
	if !requireJSON(w, r) {
		return
	}
	body, ok := readBody(w, r)
	if !ok {
		return
	}
	var in assistantPut
	dec := json.NewDecoder(bytes.NewReader(body))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&in); err != nil || dec.More() {
		writeAPIError(w, http.StatusBadRequest, "body must be one JSON object with known fields")
		return
	}
	if in.Provider != nil && *in.Provider != "anthropic" && *in.Provider != "openai" && *in.Provider != "demo" {
		writeAPIError(w, http.StatusBadRequest, "provider must be openai, anthropic or demo")
		return
	}
	for _, s := range []*string{in.AnthropicModel, in.OpenAIModel} {
		if s != nil && !shortLine(strings.TrimSpace(*s), 200) {
			writeAPIError(w, http.StatusBadRequest, "a model name must be a short single line")
			return
		}
	}
	for _, u := range []*string{in.OpenAIBaseURL, in.AnthropicBaseURL} {
		if u == nil {
			continue
		}
		if _, err := assistant.ValidateBaseURL(*u); err != nil || badText(*u) {
			writeAPIError(w, http.StatusBadRequest, "the endpoint must be an http or https URL without credentials")
			return
		}
	}
	if in.MaxSteps != nil && (*in.MaxSteps < 1 || *in.MaxSteps > assistant.MaxStepsLimit) {
		writeAPIError(w, http.StatusBadRequest, "max_steps must be between 1 and 20")
		return
	}
	section, ok := a.section(w, r)
	if !ok {
		return
	}
	set := func(k string, v any) {
		b, _ := json.Marshal(v)
		section[k] = b
	}
	if in.Provider != nil {
		set("provider", *in.Provider)
	}
	if in.AnthropicModel != nil {
		set("anthropic_model", strings.TrimSpace(*in.AnthropicModel))
	}
	if in.OpenAIBaseURL != nil {
		set("openai_base_url", strings.TrimRight(strings.TrimSpace(*in.OpenAIBaseURL), "/"))
	}
	if in.AnthropicBaseURL != nil {
		set("anthropic_base_url", strings.TrimRight(strings.TrimSpace(*in.AnthropicBaseURL), "/"))
	}
	if in.OpenAIModel != nil {
		set("openai_model", strings.TrimSpace(*in.OpenAIModel))
	}
	if in.MaxSteps != nil {
		set("max_steps", *in.MaxSteps)
	}
	if in.AITitles != nil {
		set("ai_titles", *in.AITitles)
	}
	if in.SaveToHistory != nil {
		set("save_to_history", *in.SaveToHistory)
	}
	for _, k := range []struct {
		raw  json.RawMessage
		name string
	}{{in.AnthropicAPIKey, "anthropic_api_key"}, {in.OpenAIAPIKey, "openai_api_key"}} {
		if k.raw == nil {
			continue
		}
		if string(k.raw) == "null" {
			delete(section, k.name)
			continue
		}
		var key string
		if json.Unmarshal(k.raw, &key) != nil || strings.TrimSpace(key) == "" || !shortLine(key, 512) {
			writeAPIError(w, http.StatusBadRequest, k.name+" must be null or a short single-line string")
			return
		}
		set(k.name, strings.TrimSpace(key))
	}
	payload, _ := json.Marshal(map[string]any{"namespace": assistantSection, "values": section})
	resp, err := a.d.Core.do(r.Context(), http.MethodPost, "/api/config/replace-section", bytes.NewReader(payload), "application/json")
	if err != nil {
		coreError(w, err)
		return
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		writeAPIError(w, http.StatusBadGateway, "the core refused the settings")
		return
	}
	writeJSONStatus(w, http.StatusOK, a.view(r.Context(), assistantConfigOf(section)))
}

func (a *assistantAPI) test(w http.ResponseWriter, r *http.Request) {
	if !requireJSON(w, r) {
		return
	}
	section, ok := a.section(w, r)
	if !ok {
		return
	}
	prov, problem := a.provider(assistantConfigOf(section), false)
	if prov == nil {
		writeAPIError(w, http.StatusBadRequest, problem)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
	defer cancel()
	models, err := prov.Models(ctx)
	if err != nil {
		writeAPIError(w, http.StatusBadGateway, err.Error())
		return
	}
	slices.Sort(models)
	if len(models) > 300 {
		models = models[:300]
	}
	writeJSONStatus(w, http.StatusOK, map[string]any{"ok": true, "models": models})
}

func (a *assistantAPI) chat(w http.ResponseWriter, r *http.Request) {
	if !requireJSON(w, r) {
		return
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxChatBody))
	if err != nil {
		writeAPIError(w, http.StatusRequestEntityTooLarge, "request body too large")
		return
	}
	// The AI SDK client adds fields of its own (id, trigger); only messages matter.
	var in struct {
		Messages []assistant.UIMessage `json:"messages"`
		// NeedTitle: this is the first message of a chat that has no model-written
		// title yet. Whether the model is asked to write one is the setting's call.
		NeedTitle bool `json:"need_title"`
	}
	if err := json.Unmarshal(body, &in); err != nil {
		writeAPIError(w, http.StatusBadRequest, "body must be JSON with a messages list")
		return
	}
	msgs, err := assistant.ToMessages(in.Messages)
	if err != nil {
		writeAPIError(w, http.StatusBadRequest, err.Error())
		return
	}
	section, ok := a.section(w, r)
	if !ok {
		return
	}
	cfg := assistantConfigOf(section)
	prov, problem := a.provider(cfg, true)
	if prov == nil {
		writeAPIError(w, http.StatusBadRequest, problem+". Set it up in Settings, section Assistant.")
		return
	}

	// The tools: this app's MCP server over an in-memory pipe, with the speech API
	// it already runs as the backend.
	tts := apiConfigOf(map[string]json.RawMessage{})
	if s, err := loadNamedSection(r.Context(), a.d.Core, apiSection); err == nil {
		tts = apiConfigOf(s)
	}
	ttsKey, _ := a.api.effectiveKey(tts)
	backend, err := mcp.NewBackend("http://" + tts.dial() + "/v1")
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "the speech API address is not valid")
		return
	}
	// Besides the two speech tools, the capability tools reach every installed audio.cpp model,
	// Python extension and ONNX speech model (speech, sound effects, music, speech to text)
	// without a tool per model.
	srv := mcp.NewWith(backend.WithKey(ttsKey), mcp.Options{Clips: appClips{store: a.store(), outputs: filepath.Join(a.d.Root, "outputs")}, Providers: []mcp.Provider{
		mcp.AudioCPPProvider(coreControl{a.d.Core}),
		mcp.ONNXProvider(coreControl{a.d.Core}),
		mcp.PagesProvider(extui.EnginePages{Root: a.d.Root, Auth: a.d.GradioAuth, Core: a.d.Core.do}),
	}})
	tools, err := assistant.OpenMCP(r.Context(), srv, a.store(), assistant.AllowedTools)
	if err != nil {
		writeAPIError(w, http.StatusBadGateway, err.Error())
		return
	}
	defer tools.Close()
	if cfg.SaveToHistory {
		tools.History = a.saveToHistory
	}

	// The model names the chat inside its first answer, by a tool call: no extra request.
	needTitle := cfg.AITitles && in.NeedTitle
	system := assistant.SystemPrompt(tools.Defs(), cfg.MaxSteps, assistant.DefaultMaxToolChars)
	if needTitle {
		system += "\n\n" + assistant.TitleInstruction
	}

	stream := assistant.NewUIStream(w)
	runErr := assistant.Run(r.Context(), assistant.Config{
		Provider:     prov,
		Tools:        tools,
		System:       system,
		MaxSteps:     cfg.MaxSteps,
		MaxToolChars: assistant.DefaultMaxToolChars,
		MaxTokens:    4096,
		NeedTitle:    needTitle,
	}, msgs, stream)
	if runErr != nil && r.Context().Err() == nil {
		stream.Error(runErr.Error())
	}
	stream.Finish()
}

// saveToHistory writes a clip in the layout the History page reads
// (outputs/<date>__assistant__<title>/<same>.{wav,json,png}) and returns the folder.
func (a *assistantAPI) saveToHistory(wav []byte, c assistant.ClipInfo) (string, error) {
	fields := []openai.Field{
		{Key: "model", Value: c.Model}, {Key: "voice", Value: c.Voice},
		{Key: "provider", Value: "assistant"}, {Key: "_type", Value: "assistant_mcp_tts"},
	}
	if c.Speed > 0 {
		fields = append(fields, openai.Field{Key: "speed", Value: c.Speed})
	}
	saved, _, err := openai.SaveClipFields(a.d.Root, time.Now(), "assistant", c.Text, "0.1.0", fields, wav)
	if err != nil {
		return "", err
	}
	return saved.Folder, nil
}

// saveClip copies one of the assistant's clips into the Outputs history. The
// browser says how the clip was made (the tool call's text, model and voice);
// the audio is read from the clip store, never from the request.
func (a *assistantAPI) saveClip(w http.ResponseWriter, r *http.Request) {
	if !requireJSON(w, r) {
		return
	}
	path, ok := a.store().Path(r.PathValue("id"))
	if !ok {
		http.NotFound(w, r)
		return
	}
	body, ok := readBody(w, r)
	if !ok {
		return
	}
	var in struct {
		Text  string  `json:"text"`
		Model string  `json:"model"`
		Voice string  `json:"voice"`
		Speed float64 `json:"speed"`
	}
	dec := json.NewDecoder(bytes.NewReader(body))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&in); err != nil || dec.More() {
		writeAPIError(w, http.StatusBadRequest, "body must be one JSON object with known fields")
		return
	}
	if strings.TrimSpace(in.Text) == "" || utf8.RuneCountInString(in.Text) > mcp.MaxTextChars ||
		!shortLine(in.Model, 200) || !shortLine(in.Voice, 200) || in.Speed < 0 || in.Speed > 4 {
		writeAPIError(w, http.StatusBadRequest, "text is required (up to 5000 characters); model and voice are short single lines")
		return
	}
	wav, err := os.ReadFile(path)
	if err != nil {
		writeAPIError(w, http.StatusNotFound, "that clip is no longer stored; generate it again")
		return
	}
	folder, err := a.saveToHistory(wav, assistant.ClipInfo{Text: in.Text, Model: in.Model, Voice: in.Voice, Speed: in.Speed})
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "saving to the Outputs history failed: "+err.Error())
		return
	}
	writeJSONStatus(w, http.StatusOK, map[string]string{"folder": folder})
}

func (a *assistantAPI) audio(w http.ResponseWriter, r *http.Request) {
	path, ok := a.store().Path(r.PathValue("id"))
	if !ok {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "audio/wav")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "private, max-age=3600")
	http.ServeFile(w, r, path)
}
