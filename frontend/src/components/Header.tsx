import React from "react";
import { ExternalLinkIcon, MenuIcon, SettingsIcon } from "lucide-react";
import { openSettings } from "./settings/SettingsDialog";
import { SearchTrigger } from "./menu/CommandPalette";
import { openSidebarDrawer } from "./menu/sidebarState";
import Link from "@/shims/link";
import { GradioTab, useGradioTabs } from "../functions/gradioTabs";
import { mergedGroups, splitInstalled, submenuOf, type MergedEntry, type MergedGroup } from "../functions/merged";
import { useInstalledEngines } from "../functions/engineState";
import { useChats } from "./assistant/chats";
import { OnnxEngine, useOnnxEngines } from "../functions/onnxEngines";
import { onnxMenu, onnxSubmenu } from "../functions/mergedOnnx";
import {
  AudioCppModel,
  audioCppModelHref,
  useAudioCppModels,
} from "../functions/audioCppModels";
import { ENGINES, STAGES, stageHref } from "../zero-gradio/registry";
import { FAMILIES, familyAboutHref, familyHref } from "../data/families";
import { useExtState } from "../ext-host/registry";
import { withExtPages } from "../ext-host/menu";
import { useExtPageNav } from "../ext-pages/menu";

export type Route = {
  href: string;
  text: string | React.ReactNode;
  target?: string;
  /** Status of the entry ("unstable", "early-access", "planned"): shown as a badge. */
  tags?: string[];
  subroutes?: Route[];
};

/**
 * The original UI's model lists, one per group, under the React entry: the card list of the
 * group (/react/<group>) and its model pages. The group entries of the top level are the merged lists.
 */
const reactGroups: Route[] = [
  {
    href: "/react/text-to-speech",
    text: "Text-to-Speech",
    subroutes: [
      {
        href: "/react/text-to-speech/kokoro",
        text: "Kokoro",
      },
      {
        href: "/react/text-to-speech/chatterbox",
        text: "Chatterbox",
      },
      {
        href: "/react/text-to-speech/bark",
        text: "Bark",
        subroutes: [
          {
            href: "/react/text-to-speech/bark/generation",
            text: "Generation",
          },
          {
            href: "/react/text-to-speech/bark/bark_voice_generation",
            text: "Voice Generation",
          },
          {
            href: "/react/text-to-speech/bark/voices",
            text: "Voices",
          },
          {
            href: "/react/text-to-speech/bark/bark_settings",
            text: "Settings",
          },
          {
            href: "/react/text-to-speech/bark/vocos_npz",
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
        href: "/react/text-to-speech/tortoise",
        text: "Tortoise",
      },
      {
        href: "/react/text-to-speech/maha-tts",
        text: "Maha TTS",
      },
      {
        href: "/react/text-to-speech/mms",
        text: "MMS",
      },
      {
        href: "/react/text-to-speech/vallex",
        text: "Vall-E-X",
      },
      {
        href: "/react/text-to-speech/minimax-tts",
        text: "MiniMax Cloud TTS",
      },
    ],
  },
  {
    href: "/react/speech-to-text",
    text: "Speech-to-Text",
    subroutes: [
      {
        href: "/tools/engine?pkg=tts_webui_extension.whisper",
        text: "Whisper",
      },
    ],
  },
  {
    href: "/react/audio-music-generation",
    text: "Audio/Music Generation",
    subroutes: [
      {
        href: "/react/audio-music-generation/ace-step",
        text: "ACE-Step",
      },
      {
        href: "/react/audio-music-generation/musicgen",
        text: "MusicGen",
      },
      {
        href: "/react/audio-music-generation/magnet",
        text: "MAGNeT",
      },
      {
        href: "/react/audio-music-generation/stable-audio",
        text: "Stable Audio",
      },
    ],
  },
  {
    href: "/react/audio-conversion",
    text: "Audio Conversion",
    subroutes: [
      {
        href: "/react/audio-conversion/rvc",
        text: "RVC",
      },
      {
        href: "/react/audio-conversion/demucs",
        text: "Demucs",
      },
      {
        href: "/react/audio-conversion/vocos_wav",
        text: "Vocos Wav",
      },
    ],
  },
  {
    href: "/react/conversational-ai",
    text: "Conversational AI",
    subroutes: [
      {
        href: "/tools/engine?pkg=tts_webui_extension.kimi_audio",
        text: "Kimi Audio",
      },
      {
        href: "/tools/engine?pkg=tts_webui_extension.mimo_audio",
        text: "MiMo-Audio",
      },
    ],
  },
];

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
    // The merged list of the group (installed first, the rest behind More…): added by useMenuRoutes (withMerged).
  },
  {
    href: "/speech-to-text",
    text: "Speech-to-Text",
    // The merged list of the group (installed first, the rest behind More…): added by useMenuRoutes (withMerged).
  },
  {
    href: "/audio-music-generation",
    text: "Audio/Music Generation",
    // The merged list of the group (installed first, the rest behind More…): added by useMenuRoutes (withMerged).
  },
  {
    href: "/audio-conversion",
    text: "Audio Conversion",
    // The merged list of the group (installed first, the rest behind More…): added by useMenuRoutes (withMerged).
  },
  {
    href: "/conversational-ai",
    text: "Conversational AI",
    // The merged list of the group (installed first, the rest behind More…): added by useMenuRoutes (withMerged).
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
    // Live search of the sherpa-onnx model release, on the standalone catalog server (core/cmd/onnx-models).
    href: "/onnx-search",
    text: "Onnx searcher",
  },
  {
    href: "/audiocpp",
    text: "audio.cpp",
  },
  {
    // Search of every audio.cpp model (all tasks, all packages, with tags), from the catalog compiled into the Go server (/api/go-data/audiocpp-search).
    href: "/audiocpp-search",
    text: "audio.cpp searcher",
  },
  {
    href: "/tools/engines",
    text: "Engines",
    // One entry per extension that runs in its own venv, by group: added by useMenuRoutes (withEngineTabs).
  },
  {
    // Install / update / uninstall engines and extensions: control port only.
    href: "/tools/extension-installer",
    text: "Extension Installer",
  },
  {
    // Setup, launching and updating the app: control port only.
    href: "/launcher",
    text: "Launcher",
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
    href: "/react",
    text: "React",
    // The original UI's lists and model pages, as they were before the groups became the merged lists.
    subroutes: reactGroups,
  },
  {
    href: "/merged",
    text: "Merged",
    // The models of the original UI and the engines of the catalog in one list: added by useMenuRoutes (withMerged).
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
      { href: "/tools/extension-catalog", text: "Extension Catalog" },
      { href: "/tools/extensions", text: "Extension Lists" },
      { href: "/tools/add-ons", text: "Add-ons" },
      { href: "/tools/extension-pages", text: "Extension pages" },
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
      { href: "/settings/generated-files", text: "Generated files" },
      { href: "/settings/model-location", text: "Model location" },
    ],
  },
];

/**
 * The Engines entry lists the extensions that run in their own venv (installed
 * or not; the page says what to do about the latter) by group, each one opening
 * its engine page. The entry itself (/tools/engines) lists the installed ones.
 */
const withEngineTabs = (routes: Route[], tabs: GradioTab[] | null): Route[] =>
  !tabs
    ? routes
    : routes.map((r) =>
        r.href !== "/tools/engines"
          ? r
          : {
              ...r,
              subroutes: tabs
                .map((g) => ({
                  href: `/tools/engines#${g.slug}`,
                  text: g.label,
                  subroutes: g.children
                    .filter((t) => t.pkg)
                    .map((t) => ({
                      href: `/tools/engine?pkg=${encodeURIComponent(t.pkg!)}`,
                      text: t.label,
                      ...(t.tags ? { tags: t.tags } : {}),
                    })),
                }))
                .filter((g) => g.subroutes.length > 0),
            }
      );

/**
 * The Engines entry shows each group's installed engines, and the group's other
 * engines behind its own "More…" (opened with its arrow; the label opens the
 * Engines page). A group with nothing installed stays, with just "More…". While
 * it is not known what is installed, every engine shows under its group, as the
 * catalog has them.
 */
const withInstalledFirst = (routes: Route[], installed: Record<string, boolean> | null): Route[] => {
  if (!installed) return routes;
  const pkgOf = (r: Route) => new URL(r.href, "http://x").searchParams.get("pkg") ?? "";
  return routes.map((r) => {
    if (r.href !== "/tools/engines" || !r.subroutes) return r;
    return {
      ...r,
      subroutes: r.subroutes.map((group) => {
        const children = group.subroutes ?? [];
        const here = children.filter((c) => installed[pkgOf(c)]);
        const rest = children.filter((c) => !installed[pkgOf(c)]);
        const more = { href: `${group.href}-more`, text: "More…", subroutes: rest };
        return { ...group, subroutes: rest.length > 0 ? [...here, more] : here };
      }),
    };
  });
};

/**
 * The merged content of a group, as menu entries: what is installed (and what needs no engine) first, the rest
 * behind its own "More…", like the Engines entry. A model with more than one way to open it (variants, an About
 * page) is a submenu of its own, named as in Folded ("Python · React page", "Python · Gradio tab", ...); an
 * engine with only its Gradio tab opens it directly.
 */
const mergedGroupRoutes = (
  g: MergedGroup,
  installed: Record<string, boolean> | null,
  audioCpp: AudioCppModel[] | null,
  onnx: OnnxEngine[] | null,
  moreHref: string
): Route[] => {
  const link = (e: MergedEntry): Route => ({
    href: e.href,
    text: e.title,
    ...(e.tags ? { tags: e.tags } : {}),
    ...(() => {
      const sub = onnxSubmenu(e, submenuOf(e)) ?? submenuOf(e);
      return sub.length > 0 ? { subroutes: sub } : {};
    })(),
  });
  const { here, more } = splitInstalled(g.entries, installed, audioCpp, onnx);
  return [
    ...here.map(link),
    ...(more.length > 0 ? [{ href: moreHref, text: "More…", subroutes: more.map(link) }] : []),
  ];
};

/** The five groups whose top-level entries (/text-to-speech, ...) are the merged lists. */
const MERGED_GROUP_HREFS = [
  "/text-to-speech",
  "/speech-to-text",
  "/audio-music-generation",
  "/audio-conversion",
  "/conversational-ai",
];

/**
 * The Merged entry lists the models and the engines together, by group, and each group's own entry
 * (/text-to-speech, ...) lists the same content for that group alone. Without the catalog it is just the models.
 */
const withMerged = (
  routes: Route[],
  tabs: GradioTab[] | null,
  installed: Record<string, boolean> | null,
  audioCpp: AudioCppModel[] | null,
  onnx: OnnxEngine[] | null
): Route[] => {
  const groups = mergedGroups(tabs, audioCpp, onnx);
  return routes.map((r) => {
    if (r.href === "/merged") {
      return {
        ...r,
        subroutes: groups.map((g) => ({
          href: `/merged#${g.id}`,
          text: g.title,
          subroutes: mergedGroupRoutes(g, installed, audioCpp, onnx, `/merged#${g.id}-more`),
        })),
      };
    }
    const g = MERGED_GROUP_HREFS.includes(r.href) ? groups.find((x) => `/${x.id}` === r.href) : undefined;
    return g ? { ...r, subroutes: mergedGroupRoutes(g, installed, audioCpp, onnx, `${r.href}#more`) } : r;
  });
};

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
          : { ...r, subroutes: onnxMenu(engines) }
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

const topLevelTexts = routes.map((r) => r.text).filter((t): t is string => typeof t === "string");

/** The routes the menu and the command palette offer: the static ones with the chats, ONNX engines and audio.cpp models filled in. */
export const useMenuRoutes = () => {
  const tabs = useGradioTabs();
  const installed = useInstalledEngines();
  const chats = useChats();
  const onnx = useOnnxEngines();
  const audioCpp = useAudioCppModels();
  const { pages } = useExtState();
  // the installed extension pages: each in the category its record names, tagged "Extension"
  const extPageNav = useExtPageNav(topLevelTexts);
  return {
    routes: withExtPages(
      withAudioCppModels(
        withOnnxEngines(withAssistantChats(withInstalledFirst(withEngineTabs(withMerged(routes, tabs, installed, audioCpp, onnx), tabs), installed), chats), onnx),
        audioCpp
      ),
      [...pages, ...extPageNav]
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

export const Header = ({}) => <SlimBar />;
