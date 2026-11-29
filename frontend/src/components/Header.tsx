import React from "react";
import { useRouter } from "@/shims/router";
import { ExternalLinkIcon, MenuIcon, SettingsIcon } from "lucide-react";
import { openSettings } from "./settings/SettingsDialog";
import { SearchTrigger } from "./menu/CommandPalette";
import { openSidebarDrawer } from "./menu/sidebarState";
import Link from "@/shims/link";
import {
  HostStatus,
  isGradioPath,
  launcherUrl,
  useHostStatus,
} from "../functions/hostStatus";
import { GradioTab, useGradioTabs } from "../functions/gradioTabs";
import { useChats } from "./assistant/chats";
import { OnnxEngine, onnxEngineHref, useOnnxEngines } from "../functions/onnxEngines";
import {
  AudioCppModel,
  audioCppModelHref,
  useAudioCppModels,
} from "../functions/audioCppModels";
import { ENGINES, STAGES, stageHref } from "../zero-gradio/registry";
import { FAMILIES, familyAboutHref, familyHref } from "../data/families";

export type Route = {
  href: string;
  text: string | React.ReactNode;
  target?: string;
  subroutes?: Route[];
};

export const routes: Route[] = [
  {
    href: "/",
    text: "Home",
  },
  {
    href: "/pipeline",
    text: "Pipeline",
  },
  {
    href: "/chains",
    text: "Chains",
  },
  {
    href: "/assistant",
    text: "Assistant",
  },
  {
    href: "/text-to-speech",
    text: "Text-to-Speech",
    subroutes: [
      {
        href: "/text-to-speech/kokoro",
        text: "Kokoro",
      },
      {
        href: "/text-to-speech/chatterbox",
        text: "Chatterbox",
      },
      {
        href: "/text-to-speech/bark",
        text: "Bark",
        subroutes: [
          {
            href: "/text-to-speech/bark/generation",
            text: "Generation",
          },
          {
            href: "/text-to-speech/bark/bark_voice_generation",
            text: "Voice Generation",
          },
          {
            href: "/text-to-speech/bark/voices",
            text: "Voices",
          },
          {
            href: "/text-to-speech/bark/bark_settings",
            text: "Settings",
          },
          {
            href: "/text-to-speech/bark/vocos_npz",
            text: "Vocos NPZ",
          },
          {
            href: "https://ttswebui.com/promptecho/?utm_source=react_ui",
            text: (
              <span className="inline-flex items-center">
                More Voices&nbsp;
                <ExternalLinkIcon className="inline-block w-4 h-4" />
              </span>
            ),
            target: "_blank",
          },
        ],
      },
      {
        href: "/text-to-speech/tortoise",
        text: "Tortoise",
      },
      {
        href: "/text-to-speech/maha-tts",
        text: "Maha TTS",
      },
      {
        href: "/text-to-speech/mms",
        text: "MMS",
      },
      {
        href: "/text-to-speech/vallex",
        text: "Vall-E-X",
      },
      {
        href: "/text-to-speech/minimax-tts",
        text: "MiniMax Cloud TTS",
      },
    ],
  },
  {
    href: "/speech-to-text",
    text: "Speech-to-Text",
    subroutes: [
      {
        href: "/gradio/speech-to-text/whisper",
        text: "Whisper",
      },
    ],
  },
  {
    href: "/audio-music-generation",
    text: "Audio/Music Generation",
    subroutes: [
      {
        href: "/audio-music-generation/ace-step",
        text: "ACE-Step",
      },
      {
        href: "/audio-music-generation/musicgen",
        text: "MusicGen",
      },
      {
        href: "/audio-music-generation/magnet",
        text: "MAGNeT",
      },
      {
        href: "/audio-music-generation/stable-audio",
        text: "Stable Audio",
      },
    ],
  },
  {
    href: "/audio-conversion",
    text: "Audio Conversion",
    subroutes: [
      {
        href: "/audio-conversion/rvc",
        text: "RVC",
      },
      {
        href: "/audio-conversion/demucs",
        text: "Demucs",
      },
      {
        href: "/audio-conversion/vocos_wav",
        text: "Vocos Wav",
      },
    ],
  },
  {
    href: "/conversational-ai",
    text: "Conversational AI",
    subroutes: [
      {
        href: "/gradio/conversational-ai/kimi-audio",
        text: "Kimi Audio",
      },
      {
        href: "/gradio/conversational-ai/mimo-audio",
        text: "MiMo-Audio",
      },
    ],
  },
  {
    href: "/outputs",
    text: "Outputs",
    subroutes: [
      {
        href: "/outputs/outputs",
        text: "History",
      },
      {
        href: "/outputs/favorites",
        text: "Favorites",
      },
      // {
      //   href: "/outputs/generations",
      //   text: "Generations View (Beta)",
      // },
      // {
      //   href: "/outputs/voice-drafts",
      //   text: "Voice Tree",
      // },
      {
        href: "/outputs/ffmpeg-metadata-page",
        text: "FFMPEG Metadata",
      },
      // {
      //   href: "/outputs/collections",
      //   text: "History Collections",
      // },
    ],
  },
  {
    href: "/openai",
    text: "OpenAI",
  },
  {
    href: "/onnx",
    text: "ONNX",
  },
  {
    href: "/audiocpp",
    text: "audio.cpp",
  },
  {
    href: "/gradio",
    text: "Gradio (legacy)",
    // The tabs of the Gradio UI are added by useMenuRoutes (withGradioTabs).
  },
  {
    href: "/zero-gradio",
    text: "Zero-Gradio",
    // Kokoro, and under it one entry per stage: Classic, Mirror, Lite, Custom
    subroutes: Object.values(ENGINES).map((e) => ({
      href: `/zero-gradio/${e.id}`,
      text: e.title,
      subroutes: STAGES.map((s) => ({
        href: stageHref(e.id, s.id),
        text: s.name,
      })),
    })),
  },
  {
    href: "/folded",
    text: "Folded",
    // Demo: one entry per model family, and under it the ways to run it (variants)
    subroutes: FAMILIES.map((f) => ({
      href: familyHref(f.id),
      text: f.title,
      subroutes: [
        ...(f.about ? [{ href: familyAboutHref(f.id), text: `About ${f.title}` }] : []),
        ...f.variants.map((v) => ({ href: v.href, text: v.label })),
      ],
    })),
  },
  {
    href: "/tools",
    text: "Tools",
    subroutes: [
      {
        href: "/extensions/huggingface_cache_manager",
        text: "Huggingface Cache Manager",
      },
      {
        href: "/tools/openai_tts_api",
        text: "OpenAI TTS API",
      },
      {
        href: "/tools/api_config",
        text: "API Config",
      },
      { href: "/tools/pip_list", text: "Installed Packages" },
      { href: "/tools/engines", text: "Engines" },
      { href: "/tools/extension-catalog", text: "Extension Catalog" },
      { href: "/tools/extensions", text: "Extension Lists" },
      { href: "/tools/custom-extensions", text: "Custom Extensions Installer" },
      { href: "/tools/log_viewer", text: "Log Viewer" },
      { href: "/tools/model-downloader", text: "Model Downloader" },
      { href: "/tools/youtube_tutorials", text: "YouTube Tutorials" },
    ],
  },
  {
    href: "/settings",
    text: "Settings",
    subroutes: [
      { href: "/settings/appearance", text: "Appearance" },
      { href: "/settings/server", text: "Server settings" },
      { href: "/settings/gradio-proxy", text: "Gradio proxy" },
      { href: "/settings/model-location", text: "Model location" },
    ],
  },
];

/**
 * What the menu shows while the Gradio host is not installed: the pages that
 * call it are left out (a link to a page that cannot work is a dead link) and
 * one link points at the launcher, where the host is installed.
 */
const withoutGradioPages = (routes: Route[]): Route[] =>
  routes
    .filter((r) => !isGradioPath(r.href))
    .map((r) =>
      r.subroutes ? { ...r, subroutes: withoutGradioPages(r.subroutes) } : r
    );

const HostNotice = ({
  status,
  onGradioPage,
}: {
  status: HostStatus;
  onGradioPage: boolean;
}) => {
  const url = launcherUrl(status);
  return (
    <div className="w-full p-2 mt-1 bg-yellow-50 border border-yellow-300 rounded-sm text-sm">
      {onGradioPage
        ? "This page needs the Gradio host, which is not installed. "
        : "The Gradio pages (text-to-speech, music, conversion, pipeline) need the Gradio host, which is not installed. "}
      {status.installable ? (
        url ? (
          <>
            Install it from the{" "}
            <a className="underline" href={url}>
              Extensions page of the launcher
            </a>
            .
          </>
        ) : (
          "Install it from the Extensions page of the launcher."
        )
      ) : (
        "It is managed outside this app."
      )}
    </div>
  );
};

/**
 * The Gradio entry lists the tabs of the Gradio UI as links: /gradio/<group>
 * for a top-level tab and /gradio/<group>/<tab> for a tab inside it.
 */
const withGradioTabs = (routes: Route[], tabs: GradioTab[] | null): Route[] =>
  !tabs
    ? routes
    : routes.map((r) =>
        r.href !== "/gradio"
          ? r
          : {
              ...r,
              subroutes: tabs.map((g) => ({
                href: `/gradio/${g.slug}`,
                text: g.label,
                subroutes: g.children.map((t) => ({
                  href: `/gradio/${g.slug}/${t.slug}`,
                  text: t.label,
                })),
              })),
            }
      );

/**
 * The Assistant entry lists the chats under it, newest first: /assistant/<id>.
 * The entry itself (/assistant) is a new chat.
 */
const withAssistantChats = (routes: Route[], chats: { id: string; title: string }[]): Route[] =>
  chats.length === 0
    ? routes
    : routes.map((r) =>
        r.href !== "/assistant"
          ? r
          : { ...r, subroutes: chats.map((c) => ({ href: `/assistant/${c.id}`, text: c.title })) }
      );

/**
 * The ONNX entry lists its engines under it: /onnx/<package>, one per model the
 * platform knows (installed or not; the page says what to do about the latter).
 * The entry itself (/onnx) is the overview.
 */
const withOnnxEngines = (routes: Route[], engines: OnnxEngine[] | null): Route[] =>
  !engines || engines.length === 0
    ? routes
    : routes.map((r) =>
        r.href !== "/onnx"
          ? r
          : { ...r, subroutes: engines.map((e) => ({ href: onnxEngineHref(e.package), text: e.name })) }
      );

/**
 * The audio.cpp entry lists its models under it: /audiocpp/<id>, one per model
 * the platform knows (installed or not; the page says what to do about the
 * latter). The entry itself (/audiocpp) is the page with the first installed one.
 */
const withAudioCppModels = (routes: Route[], models: AudioCppModel[] | null): Route[] =>
  !models || models.length === 0
    ? routes
    : routes.map((r) =>
        r.href !== "/audiocpp"
          ? r
          : { ...r, subroutes: models.map((m) => ({ href: audioCppModelHref(m.id), text: m.name })) }
      );

/**
 * The routes the menu and the command palette offer: all of them, except the
 * pages that call the Gradio host while it is known not to be installed.
 */
export const useMenuRoutes = () => {
  const host = useHostStatus();
  const noHost = host.kind === "known" && !host.status.installed;
  const tabs = useGradioTabs(!noHost);
  const chats = useChats();
  const onnx = useOnnxEngines();
  const audioCpp = useAudioCppModels();
  const base = noHost ? withoutGradioPages(routes) : routes;
  return {
    host,
    noHost,
    routes: withAudioCppModels(
      withOnnxEngines(withAssistantChats(withGradioTabs(base, tabs), chats), onnx),
      audioCpp
    ),
  };
};

/**
 * The top bar, only below md where the sidebar is not beside the page: the menu
 * button (opens the sidebar as a drawer), the title, the search button (the
 * palette is floating), Settings, the links and the theme. From md up the
 * sidebar holds all of these and there is no bar.
 */
const SlimBar = () => (
  <div className="sticky top-0 z-20 -mx-8 -mt-6 flex h-14 shrink-0 items-center gap-3 self-stretch border-b bg-white px-8 dark:bg-gray-900 md:hidden">
    <button
      type="button"
      aria-label="Open menu"
      title="Menu"
      onClick={openSidebarDrawer}
      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-sm border text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800"
    >
      <MenuIcon className="h-4 w-4" />
    </button>
    <Link href="/" className="whitespace-nowrap text-xl font-bold">
      TTS WebUI
    </Link>
    <SearchTrigger className="max-w-xs" />
    <div className="ml-auto flex items-center gap-2">
      <button
        type="button"
        aria-label="Settings"
        title="Settings"
        onClick={() => openSettings()}
        className="inline-flex h-8 w-8 items-center justify-center rounded-sm border text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800"
      >
        <SettingsIcon className="h-4 w-4" />
      </button>
    </div>
  </div>
);

export const Header = ({}) => {
  const { host, noHost } = useMenuRoutes();
  const router = useRouter();
  return (
    <>
      <SlimBar />
      {noHost && host.kind === "known" && (
        <HostNotice
          status={host.status}
          onGradioPage={isGradioPath(router.asPath.split("?")[0])}
        />
      )}
    </>
  );
};
