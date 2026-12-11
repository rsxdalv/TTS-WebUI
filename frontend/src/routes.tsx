import React, { Suspense, lazy } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { MovedTo, ToIntoCatalog } from "./pages/tools/ToIntoCatalog";
import { SettingsRedirect } from "./components/settings/SettingsRedirect";
import { RegisteredPage } from "./ext-host/RegisteredPage";
import { LEGACY_MODEL_PAGES } from "./functions/legacyModelPages";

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
const AudioPlayerDemo = lazy(() => import("./pages/tools/audio-player-demo"));
const ToolsPlatforms = lazy(() => import("./pages/tools/platforms"));
const ToolsMergedCatalog = lazy(() => import("./pages/tools/merged-catalog"));
const Launcher = lazy(() => import("./pages/launcher"));
const ToolsModelDownloader = lazy(() => import("./pages/tools/model_downloader"));
const ToolsYouTube = lazy(() => import("./pages/tools/youtube_tutorials"));
/** The DAW: kept out of the main bundle (the audio libraries are about 250 KB gzipped). */
const ToolsDaw = lazy(() => import("./pages/tools/daw"));
const ToolsSynth = lazy(() => import("./pages/tools/synth"));
const OpenAIEndpoints = lazy(() => import("./pages/openai"));
const AudioCppPage = lazy(() => import("./pages/audiocpp"));
const OnnxEngines = lazy(() => import("./pages/onnx"));
const AddOns = lazy(() => import("./pages/addons"));
const OnnxSearch = lazy(() => import("./pages/onnxSearch"));
const OnnxTranscribe = lazy(() => import("./pages/onnxTranscribe"));
const OnnxProcess = lazy(() => import("./pages/onnxProcess"));
const OnnxAnalyze = lazy(() => import("./pages/onnxAnalyze"));
const OnnxPunctuate = lazy(() => import("./pages/onnxPunctuate"));
const AudioCppSearch = lazy(() => import("./pages/audiocppSearch"));
const AudioCppProcess = lazy(() => import("./pages/audiocppProcess"));
/** The audio.cpp studios: a page per model family. */
const AudioCppStudios = lazy(() => import("./audiocpp-ui/Gallery"));
const AudioCppStudio = lazy(() => import("./audiocpp-ui/FamilyPage"));
const SchemaPage = lazy(() => import("./schema-ui/SchemaPage"));
const ExtPage = lazy(() => import("./ext-pages/ExtPage"));
const SpacePage = lazy(() => import("./pages/spaces/space"));
const ModelAbout = lazy(() => import("./pages/about"));
const EnginesIndex = lazy(() => import("./pages/engines"));
const EnginesOverview = lazy(() => import("./pages/engines/overview"));
const EnginePage = lazy(() => import("./pages/engines/engine"));


/** The outputs pages. */
const Outputs = lazy(() => import("./pages/outputs"));
const OutputsFfmpegMetadata = lazy(() =>
  import("./pages/outputs/ffmpeg-metadata-page")
);
const OutputsGenerations = lazy(() => import("./pages/outputs/generations"));
const OutputsVoiceDrafts = lazy(() => import("./pages/outputs/voice-drafts"));

/** The text-to-speech pages (the models' own pages ship with their extensions: see functions/legacyModelPages.ts). */
const MinimaxTts = lazy(() => import("./pages/text-to-speech/minimax-tts"));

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
      <Route path="/react/text-to-speech" element={<TextToSpeech />} />
      <Route path="/react/speech-to-text" element={<SpeechToText />} />
      <Route path="/react/audio-music-generation" element={<AudioMusicGeneration />} />
      <Route path="/react/audio-conversion" element={<AudioConversion />} />
      <Route path="/react/conversational-ai" element={<ConversationalAI />} />
      <Route path="/react/text-to-speech/minimax-tts" element={<MinimaxTts />} />
      {/* The model pages that used to live here ship with their extensions now; the old addresses open the engine page's Bundled view. */}
      {Object.entries(LEGACY_MODEL_PAGES).map(([from, to]) => (
        <Route key={from} path={from} element={<Navigate to={to} replace />} />
      ))}

      <Route path="/audio-music-generation" element={<MergedGroupPage group="audio-music-generation" />} />

      <Route path="/audio-conversion" element={<MergedGroupPage group="audio-conversion" />} />
      <Route path="/conversational-ai" element={<MergedGroupPage group="conversational-ai" />} />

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
      <Route path="/tools/audio-player" element={<AudioPlayerDemo />} />
      <Route path="/add-ons" element={<AddOns />} />
      <Route path="/openai" element={<OpenAIEndpoints />} />
      <Route path="/minimax" element={<MinimaxTts />} />
      <Route path="/audiocpp" element={<AudioCppPage />} />
      <Route path="/audiocpp/:model" element={<AudioCppPage />} />
      <Route path="/onnx" element={<OnnxEngines />} />
      <Route path="/onnx/:pkg" element={<OnnxEngines />} />
      <Route path="/extensions/onnx-search" element={<OnnxSearch />} />
      <Route path="/onnx-transcribe" element={<OnnxTranscribe />} />
      <Route path="/onnx-process" element={<OnnxProcess />} />
      <Route path="/onnx-analyze" element={<OnnxAnalyze />} />
      <Route path="/onnx-punctuate" element={<OnnxPunctuate />} />
      <Route path="/extensions/audiocpp-search" element={<AudioCppSearch />} />
      <Route path="/audiocpp-process" element={<AudioCppProcess />} />
      <Route path="/audiocpp-ui" element={<AudioCppStudios />} />
      <Route path="/audiocpp-ui/:family" element={<AudioCppStudio />} />
      <Route path="/react/schema/:id" element={<SchemaPage />} />
      <Route path="/spaces/:owner/:name" element={<SpacePage />} />
      <Route path="/about" element={<Navigate to="/extensions/catalog" replace />} />
      <Route path="/about/:family" element={<ModelAbout />} />
      <Route path="/extensions/engines" element={<EnginesOverview />} />
      <Route path="/python" element={<EnginesIndex />} />
      <Route path="/react" element={<Navigate to="/python" replace />} />
      <Route path="/python/:slug" element={<EnginePage />} />
      <Route path="/tools/installed" element={<ToIntoCatalog installed />} />
      <Route path="/extensions/platforms" element={<ToolsPlatforms />} />
      <Route path="/tools/only-installed" element={<ToIntoCatalog installed />} />
      <Route path="/extensions/catalog" element={<ToolsMergedCatalog />} />
      <Route path="/tools/merged-catalog" element={<ToIntoCatalog />} />
      <Route path="/engines" element={<MovedTo to="/extensions/engines" />} />
      <Route path="/tools/platforms" element={<MovedTo to="/extensions/platforms" />} />
      <Route path="/onnx-search" element={<MovedTo to="/extensions/onnx-search" />} />
      <Route path="/audiocpp-search" element={<MovedTo to="/extensions/audiocpp-search" />} />
      <Route path="/launcher" element={<Launcher />} />
      <Route path="/tools/add-ons" element={<Navigate to="/add-ons" replace />} />
      <Route path="/react/ext-page/:id" element={<ExtPage />} />
      <Route path="/tools/extension-catalog" element={<ToIntoCatalog />} />
      <Route path="/tools/model-downloader" element={<ToolsModelDownloader />} />
      <Route path="/tools/youtube_tutorials" element={<ToolsYouTube />} />
      <Route path="/tools/daw" element={<ToolsDaw />} />
      <Route path="/tools/synth" element={<ToolsSynth />} />
      {/* The Log Viewer is a Settings section now; its old address opens it. */}
      <Route path="/tools/log_viewer" element={<Navigate to="/settings/logs" replace />} />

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
