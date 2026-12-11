import React from "react";
import { ExternalLinkIcon, MenuIcon, SettingsIcon } from "lucide-react";
import { openSettings } from "./settings/SettingsDialog";
import { SearchTrigger } from "./menu/CommandPalette";
import { openSidebarDrawer } from "./menu/sidebarState";
import { VersionTag } from "./menu/VersionTag";
import Link from "@/shims/link";
import { GradioTab, useGradioTabs } from "../functions/gradioTabs";
import { mergedGroups, splitInstalled, submenuOf, type MergedEntry, type MergedGroup } from "../functions/merged";
import { useInstalledEngines } from "../functions/engineState";
import { useChats } from "./assistant/chats";
import { OnnxEngine, useOnnxEngines } from "../functions/onnxEngines";
import {
  AudioCppModel,
  useAudioCppModels,
} from "../functions/audioCppModels";
import { useExtState } from "../ext-host/registry";
import { withExtPages } from "../ext-host/menu";
import { useExtPageNav } from "../ext-pages/menu";
import { enginePageHref } from "../functions/enginePath";

export type Route = {
  href: string;
  text: string | React.ReactNode;
  target?: string;
  /** Status of the entry ("unstable", "early-access", "planned"): shown as a badge. */
  tags?: string[];
  subroutes?: Route[];
  /** Links elsewhere in the menu that are more exact than this one (/page?model=x of /page): on them, this one is not highlighted. */
  yieldsTo?: string[];
};

export const routes: Route[] = [
  {
    href: "/",
    text: "Home",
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
    // The merged list of the group (installed first, the rest behind More…): added by useMenuRoutes (withMerged),
    // which puts these pages after the installed models.
    subroutes: [
      // the ONNX models that are not speech: audio to text, to segments and labels; text to text
      { href: "/onnx-transcribe", text: "Transcribe (ONNX)" },
      { href: "/onnx-analyze", text: "Analyze audio (ONNX)" },
      { href: "/onnx-punctuate", text: "Punctuate (ONNX)" },
    ],
  },
  {
    href: "/audio-music-generation",
    text: "Audio/Music Generation",
    // The merged list of the group (installed first, the rest behind More…): added by useMenuRoutes (withMerged).
  },
  {
    href: "/audio-conversion",
    text: "Audio Conversion",
    // The merged list of the group (installed first, the rest behind More…): added by useMenuRoutes (withMerged),
    // which puts these pages after the installed models.
    subroutes: [
      // audio in, audio out with the ONNX models: noise removal and stem separation
      { href: "/onnx-process", text: "Enhance and separate (ONNX)" },
    ],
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
    // What extends the app: the engines and extensions installed (control port for the installer), the catalogs to
    // find more (the searchers), and the add-on pages. An extension page can name this group to be listed here.
    href: "/engines",
    text: "Extensions",
    subroutes: [
      // the engines by what runs the models: Python (the extensions in their own venv: open one to start, stop or
      // manage it) and the ones with no Python, which the OpenAI-style endpoints, ONNX and audio.cpp platforms have
      // (their models open from there)
      {
        href: "/engines",
        text: "Engines",
        subroutes: [
          { href: "/python", text: "Python" },
          { href: "/openai", text: "OpenAI" },
          { href: "/onnx", text: "ONNX" },
          { href: "/audiocpp", text: "audio.cpp" },
        ],
      },
      // Install / update / uninstall extensions by platform, and the add-ons (control port only for installing).
      { href: "/tools/installed", text: "Installed" },
      // The same extensions, narrowed to what is on this computer; and widened, to find something new.
      { href: "/tools/only-installed", text: "Only Installed" },
      { href: "/tools/merged-catalog", text: "Merged Catalog" },
      // What they run on: the platforms, the system checks and their disk (control port only).
      { href: "/tools/platforms", text: "Platforms" },
      // The online catalog, and Add from JSON (a section of the same page).
      { href: "/tools/extension-catalog", text: "Catalog" },
      // Live search of the model releases, installing from the result: sherpa-onnx (the app's own catalog) and audio.cpp.
      { href: "/onnx-search", text: "Onnx searcher" },
      { href: "/audiocpp-search", text: "audio.cpp searcher" },
    ],
  },
  {
    href: "/tools",
    text: "Tools",
    subroutes: [
      { href: "/pipeline", text: "Pipeline" },
      { href: "/chains", text: "Chains" },
      // The About pages of the models: what each one is, where it comes from, with links to read more.
      { href: "/about", text: "About models" },
      // Lightweight multitrack editor: edit, record, mix, save to History.
      { href: "/tools/daw", text: "DAW" },
      // SoundFont instruments and a Tone.js synth: notes or MIDI in, audio out.
      { href: "/tools/synth", text: "Synth" },
      // audio in, audio out with the audio.cpp models: voice conversion and stem separation
      { href: "/audiocpp-process", text: "Convert and separate" },
      { href: "/tools/model-downloader", text: "Model Downloader" },
      { href: "/tools/youtube_tutorials", text: "YouTube Tutorials" },
      // the one engine of the catalog that is in none of the model groups
      { href: enginePageHref("tts_webui_extension.xtts_ft_demo"), text: "XTTS Fine-tuning" },
    ],
  },
  {
    href: "/settings",
    text: "Settings",
    subroutes: [
      { href: "/settings/appearance", text: "Appearance" },
      { href: "/settings/server", text: "Server settings" },
      { href: "/settings/generated-files", text: "Generated files" },
      { href: "/settings/storage", text: "Storage" },
      // Setup, launching and updating the app: control port only (the section says so on the normal port).
      { href: "/settings/launcher", text: "Launcher" },
      { href: "/settings/model-location", text: "Model location" },
    ],
  },
];

/**
 * The merged content of a group, as menu entries: what is installed (and what needs no engine) first, then the
 * group's own pages (`pages`), the rest behind its own "More…". A model with more than one way to open it (variants, an About
 * page) is a submenu of its own, named runtime first ("Python · React page", "Python · Gradio tab", ...); an
 * engine with only its Gradio tab opens it directly.
 */
const mergedGroupRoutes = (
  g: MergedGroup,
  installed: Record<string, boolean> | null,
  audioCpp: AudioCppModel[] | null,
  onnx: OnnxEngine[] | null,
  moreHref: string,
  pages: Route[]
): Route[] => {
  const link = (e: MergedEntry): Route => ({
    href: e.href,
    text: e.title,
    ...(e.tags ? { tags: e.tags } : {}),
    ...(submenuOf(e).length > 0 ? { subroutes: submenuOf(e) } : {}),
  });
  const { here, more } = splitInstalled(g.entries, installed, audioCpp, onnx);
  // a model's link to one of the pages (/onnx-transcribe?model=x) takes the highlight from the page's own link
  const modelHrefs = g.entries.flatMap((e) => [e.href, ...e.variants.map((v) => v.href)]);
  return [
    ...here.map(link),
    ...pages.map((p) => ({ ...p, yieldsTo: modelHrefs.filter((h) => h.startsWith(`${p.href}?`)) })),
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
    const g = MERGED_GROUP_HREFS.includes(r.href) ? groups.find((x) => `/${x.id}` === r.href) : undefined;
    return g ? { ...r, subroutes: mergedGroupRoutes(g, installed, audioCpp, onnx, `${r.href}#more`, r.subroutes ?? []) } : r;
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

const topLevelTexts = routes.map((r) => r.text).filter((t): t is string => typeof t === "string");

/** The routes the menu and the command palette offer: the static ones with the chats and the merged model lists filled in. */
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
      withAssistantChats(withMerged(routes, tabs, installed, audioCpp, onnx), chats),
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
    <span className="flex shrink-0 items-baseline gap-1.5">
      <Link href="/" className="whitespace-nowrap text-xl font-bold">
        TTS WebUI
      </Link>
      {/* a phone has no room for it beside the search button; the sidebar drawer shows it */}
      <span className="max-[479px]:hidden">
        <VersionTag />
      </span>
    </span>
    <SearchTrigger className="min-w-0 max-w-xs flex-1" />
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
