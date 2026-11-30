import React, { Suspense, lazy } from "react";
import { Navigate, Route, Routes, useLocation, useParams } from "react-router-dom";
import { SettingsRedirect } from "./components/settings/SettingsRedirect";
import { RegisteredPage } from "./ext-host/RegisteredPage";

/**
 * The routes of the app.
 *
 * The page components are in src/pages; this table lists them with their
 * paths.
 *
 * The API routes are not here: they belong to the Go server. The Vite dev
 * server proxies /api to it.
 */

/** The home page: the model list. */
const Home = lazy(() => import("./pages/index"));

/** The model lists. */
const MergedGroupPage = lazy(() => import("./pages/merged-group"));
const TextToSpeech = lazy(() => import("./pages/text-to-speech"));
const SpeechToText = lazy(() => import("./pages/speech-to-text"));
const AudioMusicGeneration = lazy(() =>
  import("./pages/audio-music-generation")
);
const AudioConversion = lazy(() => import("./pages/audio-conversion"));
const ConversationalAI = lazy(() => import("./pages/conversational-ai"));

/** The pipeline page. */
const Pipeline = lazy(() => import("./pages/pipeline"));

/** The chain editor: a node graph. */
const Chains = lazy(() => import("./pages/chains"));
/** The Assistant: a chat on this app's MCP tools. */
const Assistant = lazy(() => import("./pages/assistant"));

/** The tools pages. */
const Tools = lazy(() => import("./pages/tools"));
const ToolsGpuInfo = lazy(() => import("./pages/tools/gpu_info"));
const FrameDemo = lazy(() => import("./pages/tools/frame-demo"));
const ToolsApiConfig = lazy(() => import("./pages/tools/api_config"));
const ToolsOpenAITTSApi = lazy(() => import("./pages/tools/openai_tts_api"));
const ToolsPipList = lazy(() => import("./pages/tools/pip_list"));
const ToolsExtensions = lazy(() => import("./pages/tools/extensions"));
const ToolsExtensionInstaller = lazy(() => import("./pages/tools/extension_installer"));
const Launcher = lazy(() => import("./pages/launcher"));
const ToolsAddOns = lazy(() => import("./pages/tools/add_ons"));
const ToolsCustomExtensions = lazy(() => import("./pages/tools/custom_extensions"));
const ToolsExtensionCatalog = lazy(() => import("./pages/tools/extension_catalog"));
const ToolsModelDownloader = lazy(() => import("./pages/tools/model_downloader"));
const ToolsYouTube = lazy(() => import("./pages/tools/youtube_tutorials"));
const OpenAIEndpoints = lazy(() => import("./pages/openai"));
const AudioCppPage = lazy(() => import("./pages/audiocpp"));
const OnnxEngines = lazy(() => import("./pages/onnx"));
const OnnxSearch = lazy(() => import("./pages/onnxSearch"));
const AudioCppSearch = lazy(() => import("./pages/audiocppSearch"));
const LegacyGradioRedirect = lazy(() => import("./pages/legacy-gradio-redirect"));
const ZeroGradioIndex = lazy(() => import("./pages/zero-gradio"));
const ZeroGradioEngine = lazy(() => import("./pages/zero-gradio/engine"));
const ZeroGradioStage = lazy(() => import("./pages/zero-gradio/stage"));
const SchemaPage = lazy(() => import("./schema-ui/SchemaPage"));
const ExtPage = lazy(() => import("./ext-pages/ExtPage"));
const ExtPagesList = lazy(() => import("./ext-pages/ExtPagesList"));
const SpacePage = lazy(() => import("./pages/spaces/space"));
const FoldedIndex = lazy(() => import("./pages/folded"));
const FoldedFamily = lazy(() => import("./pages/folded/family"));
const FoldedAbout = lazy(() => import("./pages/folded/about"));
const EnginesIndex = lazy(() => import("./pages/engines"));
const EnginePage = lazy(() => import("./pages/engines/engine"));
const LegacyEngineRedirect = lazy(() => import("./pages/engines/legacy"));
const ToolsLogViewer = lazy(() => import("./pages/tools/log_viewer"));


/** The outputs pages. */
const Outputs = lazy(() => import("./pages/outputs"));
const OutputsFfmpegMetadata = lazy(() =>
  import("./pages/outputs/ffmpeg-metadata-page")
);
const OutputsGenerations = lazy(() => import("./pages/outputs/generations"));
const OutputsVoiceDrafts = lazy(() => import("./pages/outputs/voice-drafts"));

/** The text-to-speech pages. */
const Bark = lazy(() => import("./pages/text-to-speech/bark"));
const BarkGeneration = lazy(() =>
  import("./pages/text-to-speech/bark/generation")
);
const BarkVoiceGeneration = lazy(() =>
  import("./pages/text-to-speech/bark/bark_voice_generation")
);
const BarkVoices = lazy(() => import("./pages/text-to-speech/bark/voices"));
const BarkSettings = lazy(() =>
  import("./pages/text-to-speech/bark/bark_settings")
);
const BarkVocosNpz = lazy(() =>
  import("./pages/text-to-speech/bark/vocos_npz")
);
const Chatterbox = lazy(() => import("./pages/text-to-speech/chatterbox"));
const Kokoro = lazy(() => import("./pages/text-to-speech/kokoro"));
const MahaTts = lazy(() => import("./pages/text-to-speech/maha-tts"));
const MinimaxTts = lazy(() => import("./pages/text-to-speech/minimax-tts"));
const Mms = lazy(() => import("./pages/text-to-speech/mms"));
const Tortoise = lazy(() => import("./pages/text-to-speech/tortoise"));
const Vallex = lazy(() => import("./pages/text-to-speech/vallex"));

/** The audio-conversion pages. */
const Demucs = lazy(() => import("./pages/audio-conversion/demucs"));
const Rvc = lazy(() => import("./pages/audio-conversion/rvc"));
const VocosWav = lazy(() => import("./pages/audio-conversion/vocos_wav"));

/** The audio-music-generation pages. */
const AceStep = lazy(() => import("./pages/audio-music-generation/ace-step"));
const Magnet = lazy(() => import("./pages/audio-music-generation/magnet"));
const Musicgen = lazy(() => import("./pages/audio-music-generation/musicgen"));
const StableAudio = lazy(() =>
  import("./pages/audio-music-generation/stable-audio")
);

/** The extension pages. */
const Extension = lazy(() => import("./pages/extensions/[name]"));
const HuggingFaceCacheManager = lazy(() =>
  import("./pages/extensions/huggingface_cache_manager")
);

/** The remaining pages. */
const Placeholder = lazy(() => import("./pages/placeholder"));
const TestGradioProxy = lazy(() => import("./pages/test-gradio-proxy"));

/**
 * The History pages: /outputs/outputs, /outputs/favorites and
 * /outputs/collections/<name>, as a list or (?view=gallery) a gallery. The
 * list is asked for a page at a time, so it stays fast with a long history.
 */
const OutputsHistory = lazy(() => import("./pages/outputs/paged"));

/** The loading state of a page, while a page loads. */
const Loading = () => (
  <div className="flex min-h-screen w-full items-center justify-start">
    <div className="h-8 w-8 animate-spin rounded-full border-2 border-gray-300 border-t-gray-900" />
  </div>
);

/** Redirects to another path and keeps the query string (/engine?pkg=...). */
const RedirectKeepingSearch = ({ to }: { to: string }) => {
  const { search } = useLocation();
  return <Navigate to={to + search} replace />;
};

/** The About page moved from /folded/<family>/about to /about/<family>. */
const OldAboutRedirect = () => <Navigate to={`/about/${useParams().family ?? ""}`} replace />;

/**
 * The model pages moved under /react/<group>/…: an old /<group>/<page> address (a
 * bookmark, a link saved in a generation's metadata) goes to the new one. The
 * group's own page (/<group>) is not redirected.
 */
const LegacyReactPath = ({ group }: { group: string }) => {
  const rest = useParams()["*"] ?? "";
  const { search, hash } = useLocation();
  return <Navigate to={`/react/${group}/${rest}${search}${hash}`} replace />;
};
const LEGACY_GROUPS = [
  "text-to-speech",
  "speech-to-text",
  "audio-music-generation",
  "audio-conversion",
  "conversational-ai",
];

export const AppRoutes = () => (
  <Suspense fallback={<Loading />}>
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/pipeline" element={<Pipeline />} />
      <Route path="/chains" element={<Chains />} />
      <Route path="/assistant/:chat?" element={<Assistant />} />
      <Route path="/placeholder" element={<Placeholder />} />
      <Route path="/test-gradio-proxy" element={<TestGradioProxy />} />

      {/* A group is the merged list of its models and engines; the original card lists are at /react/<group>. */}
      <Route path="/text-to-speech" element={<MergedGroupPage group="text-to-speech" />} />
      <Route path="/speech-to-text" element={<MergedGroupPage group="speech-to-text" />} />
      {/* The model lists of the original UI, and below them the model pages: /react/<group>/<page>. */}
      <Route path="/react" element={<RedirectKeepingSearch to="/react/text-to-speech" />} />
      <Route path="/react/text-to-speech" element={<TextToSpeech />} />
      <Route path="/react/speech-to-text" element={<SpeechToText />} />
      <Route path="/react/audio-music-generation" element={<AudioMusicGeneration />} />
      <Route path="/react/audio-conversion" element={<AudioConversion />} />
      <Route path="/react/conversational-ai" element={<ConversationalAI />} />
      <Route path="/react/text-to-speech/bark" element={<Bark />} />
      <Route
        path="/react/text-to-speech/bark/generation"
        element={<BarkGeneration />}
      />
      <Route
        path="/react/text-to-speech/bark/bark_voice_generation"
        element={<BarkVoiceGeneration />}
      />
      <Route path="/react/text-to-speech/bark/voices" element={<BarkVoices />} />
      <Route
        path="/react/text-to-speech/bark/bark_settings"
        element={<BarkSettings />}
      />
      <Route path="/react/text-to-speech/bark/vocos_npz" element={<BarkVocosNpz />} />
      <Route path="/react/text-to-speech/chatterbox" element={<Chatterbox />} />
      <Route path="/react/text-to-speech/kokoro" element={<Kokoro />} />
      <Route path="/react/text-to-speech/maha-tts" element={<MahaTts />} />
      <Route path="/react/text-to-speech/minimax-tts" element={<MinimaxTts />} />
      <Route path="/react/text-to-speech/mms" element={<Mms />} />
      <Route path="/react/text-to-speech/tortoise" element={<Tortoise />} />
      <Route path="/react/text-to-speech/vallex" element={<Vallex />} />

      <Route path="/audio-music-generation" element={<MergedGroupPage group="audio-music-generation" />} />
      <Route path="/react/audio-music-generation/ace-step" element={<AceStep />} />
      <Route path="/react/audio-music-generation/magnet" element={<Magnet />} />
      <Route path="/react/audio-music-generation/musicgen" element={<Musicgen />} />
      <Route
        path="/react/audio-music-generation/stable-audio"
        element={<StableAudio />}
      />

      <Route path="/audio-conversion" element={<MergedGroupPage group="audio-conversion" />} />
      <Route path="/conversational-ai" element={<MergedGroupPage group="conversational-ai" />} />
      <Route path="/react/audio-conversion/demucs" element={<Demucs />} />
      <Route path="/react/audio-conversion/rvc" element={<Rvc />} />
      <Route path="/react/audio-conversion/vocos_wav" element={<VocosWav />} />

      {LEGACY_GROUPS.map((g) => (
        <Route key={g} path={`/${g}/*`} element={<LegacyReactPath group={g} />} />
      ))}

      <Route path="/outputs" element={<Outputs />} />
      <Route
        path="/outputs/ffmpeg-metadata-page"
        element={<OutputsFfmpegMetadata />}
      />
      <Route path="/outputs/generations" element={<OutputsGenerations />} />
      <Route path="/outputs/voice-drafts" element={<OutputsVoiceDrafts />} />

      <Route path="/tools" element={<Tools />} />
      <Route path="/tools/gpu_info" element={<ToolsGpuInfo />} />
      <Route path="/tools/frame-demo" element={<FrameDemo />} />
      <Route path="/tools/api_config" element={<ToolsApiConfig />} />
      <Route path="/tools/pip_list" element={<ToolsPipList />} />
      <Route path="/openai" element={<OpenAIEndpoints />} />
      <Route path="/tools/openai_tts_api" element={<ToolsOpenAITTSApi />} />
      <Route path="/minimax" element={<MinimaxTts />} />
      <Route path="/audiocpp" element={<AudioCppPage />} />
      <Route path="/audiocpp/:model" element={<AudioCppPage />} />
      <Route path="/onnx" element={<OnnxEngines />} />
      <Route path="/onnx/:pkg" element={<OnnxEngines />} />
      <Route path="/onnx-search" element={<OnnxSearch />} />
      <Route path="/audiocpp-search" element={<AudioCppSearch />} />
      {/* The old addresses of the Gradio UI: an engine's tab opens its engine page, anything else the home page. */}
      <Route path="/gradio" element={<LegacyGradioRedirect />} />
      <Route path="/zero-gradio" element={<ZeroGradioIndex />} />
      <Route path="/zero-gradio/:engine" element={<ZeroGradioEngine />} />
      <Route path="/zero-gradio/:engine/:stage" element={<ZeroGradioStage />} />
      <Route path="/react/schema/:id" element={<SchemaPage />} />
      <Route path="/spaces/:owner/:name" element={<SpacePage />} />
      <Route path="/folded" element={<FoldedIndex />} />
      <Route path="/folded/:family" element={<FoldedFamily />} />
      <Route path="/about/:family" element={<FoldedAbout />} />
      <Route path="/folded/:family/about" element={<OldAboutRedirect />} />
      <Route path="/gradio/:group" element={<LegacyGradioRedirect />} />
      <Route path="/gradio/:group/:tab" element={<LegacyGradioRedirect />} />
      <Route path="/python" element={<EnginesIndex />} />
      <Route path="/python/:slug" element={<EnginePage />} />
      {/* The old addresses of the Engines pages. */}
      <Route path="/tools/engines" element={<Navigate to="/python" replace />} />
      <Route path="/engines" element={<Navigate to="/python" replace />} />
      <Route path="/tools/engine" element={<LegacyEngineRedirect />} />
      <Route path="/tools/engine/:slug" element={<LegacyEngineRedirect />} />
      <Route path="/engine" element={<LegacyEngineRedirect />} />
      <Route path="/tools/extensions" element={<ToolsExtensions />} />
      <Route path="/tools/extension-installer" element={<ToolsExtensionInstaller />} />
      <Route path="/tools/extension-installer-embedded" element={<RedirectKeepingSearch to="/tools/extension-installer" />} />
      <Route path="/launcher" element={<Launcher />} />
      <Route path="/tools/add-ons" element={<ToolsAddOns />} />
      <Route path="/tools/extension-pages" element={<ExtPagesList />} />
      <Route path="/react/ext-page/:id" element={<ExtPage />} />
      <Route path="/tools/custom-extensions" element={<ToolsCustomExtensions />} />
      <Route path="/tools/extension-catalog" element={<ToolsExtensionCatalog />} />
      <Route path="/tools/model-downloader" element={<ToolsModelDownloader />} />
      <Route path="/tools/youtube_tutorials" element={<ToolsYouTube />} />
      <Route path="/tools/log_viewer" element={<ToolsLogViewer />} />
      {/* These two moved to Settings. */}
      <Route path="/tools/model_location" element={<RedirectKeepingSearch to="/settings/model-location" />} />
      <Route path="/tools/server_settings" element={<RedirectKeepingSearch to="/settings/server" />} />

      {/* Settings is a window, not a page: these open it (on the section) over the home page. */}
      <Route path="/settings" element={<SettingsRedirect />} />
      <Route path="/settings/:section" element={<SettingsRedirect />} />

      <Route
        path="/extensions/huggingface_cache_manager"
        element={<HuggingFaceCacheManager />}
      />
      {/* The extension page comes after the fixed extension page, so
          /extensions/huggingface_cache_manager wins. */}
      <Route path="/extensions/:name" element={<Extension />} />

      {/* The History pages take the collection from the address: outputs,
          favorites, or collections/<name>. The fixed /outputs/... pages above win. */}
      <Route path="/outputs/:name/:sub?" element={<OutputsHistory />} />
      {/* Last: a path no page above answers belongs to an add-on module, if one registered it. */}
      <Route path="*" element={<RegisteredPage />} />
    </Routes>
  </Suspense>
);
