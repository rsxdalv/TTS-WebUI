import React from "react";
import {
  AudioLinesIcon,
  BotIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  HardDriveIcon,
  InfoIcon,
  Maximize2Icon,
  Minimize2Icon,
  NetworkIcon,
  PaletteIcon,
  RocketIcon,
  ScrollTextIcon,
  SearchIcon,
  ServerIcon,
  Share2Icon,
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "../../lib/utils";
import { AboutSettings } from "./AboutSettings";
import { AppearanceSettings } from "./AppearanceSettings";
import { AssistantSettings } from "./AssistantSettings";
import { GeneratedFilesSettings } from "./GeneratedFilesSettings";
import { LauncherSettings } from "./LauncherSettings";
import { LogsSettings } from "./LogsSettings";
import { OnnxCatalogSettings } from "./OnnxCatalogSettings";
import { OPENAI_API_PAGES, OpenAiTtsApiSettings } from "./OpenAiApiSettings";
import { ServerSettings } from "./ServerSettings";
import { SharingSettings } from "./SharingSettings";
import { STORAGE_PAGES, StorageSettings } from "./StorageSettings";
import { SettingsSectionContext } from "./SettingsForm";

/**
 * The Settings window of the sidebar layout: a floating dialog with the
 * sections on the left and the chosen one on the right (the way Open WebUI
 * does it). Opened from the sidebar's Settings button, or by the palette.
 * A new section is one more entry in SECTIONS; its id is the last part of its
 * page path (/settings/<id>), which is how the palette finds it. A section can
 * have `children` (Storage has audio.cpp, ONNX ...): they are listed under it
 * while it is open, and the section itself is their overview.
 */
type Child = { id: string; label: string; render: () => React.ReactNode };

const SECTIONS = [
  { id: "appearance", label: "Appearance", icon: PaletteIcon, render: () => <AppearanceSettings /> },
  { id: "server", label: "Server settings", icon: ServerIcon, render: () => <ServerSettings /> },
  { id: "sharing", label: "Sharing", icon: Share2Icon, render: () => <SharingSettings /> },
  { id: "generated-files", label: "Generated files", icon: NetworkIcon, render: () => <GeneratedFilesSettings /> },
  { id: "storage", label: "Storage", icon: HardDriveIcon, render: () => <StorageSettings />, children: STORAGE_PAGES },
  { id: "onnx-catalog", label: "ONNX catalog", icon: SearchIcon, render: () => <OnnxCatalogSettings /> },
  { id: "launcher", label: "Launcher", icon: RocketIcon, render: () => <LauncherSettings /> },
  { id: "logs", label: "Logs", icon: ScrollTextIcon, render: () => <LogsSettings /> },
  { id: "assistant", label: "Assistant", icon: BotIcon, render: () => <AssistantSettings /> },
  { id: "openai-tts-api", label: "OpenAI TTS API", icon: AudioLinesIcon, render: () => <OpenAiTtsApiSettings />, children: OPENAI_API_PAGES },
  { id: "about", label: "About", icon: InfoIcon, render: () => <AboutSettings /> },
] as const;

export type SectionId = (typeof SECTIONS)[number]["id"];

/** The pages under a section, none for most. */
const childrenOf = (s: { id: string; children?: readonly Child[] }): readonly Child[] => s.children ?? [];

/** The section a /settings/<id> path stands for, if there is one. */
export const sectionOfPath = (href: string): SectionId | undefined => {
  // The section that was called Gradio proxy before the host went away keeps its old address.
  // Model location is part of Storage now.
  const path =
    href === "/settings/gradio-proxy"
      ? "/settings/generated-files"
      : href === "/settings/model-location"
        ? "/settings/storage"
        : href;
  return SECTIONS.find((s) => path === `/settings/${s.id}`)?.id;
};

const EVENT = "tts-webui-settings";

type Wanted = { section?: SectionId; sub?: string };

// Asked for before any window listens: the /settings/<section> routes ask, then
// redirect to a page whose window has not mounted yet.
let pending: Wanted | null = null;

/** Opens the window, at a section and, if it has pages under it, at one of them (`sub` is the page id). */
export const openSettings = (section?: SectionId, sub?: string) => {
  pending = { section, sub };
  window.dispatchEvent(new CustomEvent<Wanted>(EVENT, { detail: { section, sub } }));
};

export const SettingsDialog = () => {
  const [open, setOpen] = React.useState(false);
  const [section, setSection] = React.useState<SectionId>(SECTIONS[0].id);
  // the page under the section (Storage > audio.cpp); null is the section itself
  const [sub, setSub] = React.useState<string | null>(null);
  const [dirty, setDirty] = React.useState(false);
  const [slot, setSlot] = React.useState<HTMLElement | null>(null);
  // Normal is a floating window; maximized fills most of the screen (for the wide Storage tables and lists).
  const [maximized, setMaximized] = React.useState(false);

  React.useEffect(() => {
    const show = (wanted?: Wanted) => {
      pending = null;
      const found = SECTIONS.find((s) => s.id === wanted?.section);
      if (found) {
        setSection(found.id);
        setSub(wanted?.sub && childrenOf(found).some((c) => c.id === wanted.sub) ? wanted.sub : null);
      }
      setOpen(true);
    };
    if (pending) show(pending);
    const onEvent = (e: Event) => show((e as CustomEvent<Wanted | undefined>).detail);
    window.addEventListener(EVENT, onEvent);
    return () => window.removeEventListener(EVENT, onEvent);
  }, []);

  const current = SECTIONS.find((s) => s.id === section) ?? SECTIONS[0];
  const page = childrenOf(current).find((c) => c.id === sub);

  // Edits that are not saved are not thrown away without asking.
  const mayLeave = () => !dirty || window.confirm("You have unsaved changes. Discard them?");

  const choose = (nextSection: SectionId, nextSub: string | null) => {
    if (nextSection === current.id && nextSub === (page?.id ?? null)) return;
    if (!mayLeave()) return;
    setDirty(false);
    setSection(nextSection);
    setSub(nextSub);
  };
  // a page asks to go to another page of its section (Storage overview: open audio.cpp)
  const goTo = (to: string) => choose(current.id, to);
  const goToRef = React.useRef(goTo);
  goToRef.current = goTo;
  const context = React.useMemo(() => ({ setDirty, slot, goTo: (to: string) => goToRef.current(to) }), [slot]);

  const itemClass = (active: boolean, indent: boolean) =>
    cn(
      "flex items-center gap-2.5 whitespace-nowrap rounded-md px-3 py-2 text-left text-sm",
      indent && "md:pl-9",
      active
        ? "bg-gray-100 font-medium text-gray-900 dark:bg-gray-800 dark:text-gray-100"
        : "text-gray-600 hover:bg-gray-50 dark:text-gray-400 dark:hover:bg-gray-800/60",
    );
  const unsavedDot = (
    <span role="img" aria-label="Unsaved changes" title="Unsaved changes" className="ml-auto h-2 w-2 rounded-full bg-amber-500" />
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !mayLeave()) return;
        if (!next) setDirty(false);
        setOpen(next);
      }}
    >
      <DialogContent
        className={cn(
          "flex flex-col gap-0 overflow-hidden p-0 sm:rounded-xl",
          maximized ? "h-[94vh] w-[96vw] max-w-[96vw]" : "h-[min(40rem,88vh)] max-w-4xl",
        )}
      >
        {/* pr-14 keeps the title and the maximize button clear of the dialog's close button */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b py-3.5 pl-5 pr-14">
          <DialogTitle className="text-lg font-semibold">Settings</DialogTitle>
          <button
            type="button"
            onClick={() => setMaximized((m) => !m)}
            aria-pressed={maximized}
            aria-label={maximized ? "Restore settings size" : "Maximize settings"}
            title={maximized ? "Restore size" : "Maximize"}
            className="rounded-md p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100"
          >
            {maximized ? <Minimize2Icon className="h-4 w-4" /> : <Maximize2Icon className="h-4 w-4" />}
          </button>
        </div>
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          <nav
            aria-label="Settings sections"
            className="flex shrink-0 gap-1 overflow-x-auto border-b p-2 md:w-52 md:flex-col md:overflow-visible md:overflow-y-auto md:border-b-0 md:border-r"
          >
            {SECTIONS.map((s) => {
              const Icon = s.icon;
              const kids = childrenOf(s);
              const isOpen = s.id === current.id;
              const active = isOpen && !page;
              return (
                <React.Fragment key={s.id}>
                  <button
                    type="button"
                    aria-current={active ? "page" : undefined}
                    aria-expanded={kids.length > 0 ? isOpen : undefined}
                    onClick={() => choose(s.id, null)}
                    className={itemClass(active, false)}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {s.label}
                    {active && dirty && unsavedDot}
                    {kids.length > 0 &&
                      !(active && dirty) &&
                      (isOpen ? (
                        <ChevronDownIcon className="ml-auto h-3.5 w-3.5 shrink-0" />
                      ) : (
                        <ChevronRightIcon className="ml-auto h-3.5 w-3.5 shrink-0" />
                      ))}
                  </button>
                  {isOpen &&
                    kids.map((c) => {
                      const on = page?.id === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          aria-current={on ? "page" : undefined}
                          onClick={() => choose(s.id, c.id)}
                          className={itemClass(on, true)}
                        >
                          {c.label}
                          {on && dirty && unsavedDot}
                        </button>
                      );
                    })}
                </React.Fragment>
              );
            })}
          </nav>
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <SettingsSectionContext.Provider value={context}>
              <div className="min-h-0 flex-1 overflow-y-auto p-5">
                <React.Fragment key={`${current.id}/${page?.id ?? ""}`}>{page ? page.render() : current.render()}</React.Fragment>
              </div>
              {/* The save bar of the section is drawn here, under the scrolling area. */}
              <div ref={setSlot} className="shrink-0" />
            </SettingsSectionContext.Provider>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
