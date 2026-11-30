import React from "react";
import { BotIcon, HardDriveIcon, InfoIcon, NetworkIcon, PaletteIcon, RocketIcon, ScrollTextIcon, ServerIcon } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "../../lib/utils";
import { AboutSettings } from "./AboutSettings";
import { AppearanceSettings } from "./AppearanceSettings";
import { AssistantSettings } from "./AssistantSettings";
import { GeneratedFilesSettings } from "./GeneratedFilesSettings";
import { LauncherSettings } from "./LauncherSettings";
import { LogsSettings } from "./LogsSettings";
import { ServerSettings } from "./ServerSettings";
import { StorageSettings } from "./StorageSettings";
import { SettingsSectionContext } from "./SettingsForm";

/**
 * The Settings window of the sidebar layout: a floating dialog with the
 * sections on the left and the chosen one on the right (the way Open WebUI
 * does it). Opened from the sidebar's Settings button, or by the palette.
 * A new section is one more entry in SECTIONS; its id is the last part of its
 * page path (/settings/<id>), which is how the palette finds it.
 */
const SECTIONS = [
  { id: "appearance", label: "Appearance", icon: PaletteIcon, render: () => <AppearanceSettings /> },
  { id: "server", label: "Server settings", icon: ServerIcon, render: () => <ServerSettings /> },
  { id: "generated-files", label: "Generated files", icon: NetworkIcon, render: () => <GeneratedFilesSettings /> },
  { id: "storage", label: "Storage", icon: HardDriveIcon, render: () => <StorageSettings /> },
  { id: "launcher", label: "Launcher", icon: RocketIcon, render: () => <LauncherSettings /> },
  { id: "logs", label: "Logs", icon: ScrollTextIcon, render: () => <LogsSettings /> },
  { id: "assistant", label: "Assistant", icon: BotIcon, render: () => <AssistantSettings /> },
  { id: "about", label: "About", icon: InfoIcon, render: () => <AboutSettings /> },
] as const;

export type SectionId = (typeof SECTIONS)[number]["id"];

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

// Asked for before any window listens: the /settings/<section> routes ask, then
// redirect to a page whose window has not mounted yet.
let pending: { section?: SectionId } | null = null;

export const openSettings = (section?: SectionId) => {
  pending = { section };
  window.dispatchEvent(new CustomEvent<SectionId | undefined>(EVENT, { detail: section }));
};

export const SettingsDialog = () => {
  const [open, setOpen] = React.useState(false);
  const [section, setSection] = React.useState<SectionId>(SECTIONS[0].id);
  const [dirty, setDirty] = React.useState(false);
  const [slot, setSlot] = React.useState<HTMLElement | null>(null);

  React.useEffect(() => {
    const show = (wanted?: SectionId) => {
      pending = null;
      if (wanted && SECTIONS.some((s) => s.id === wanted)) setSection(wanted);
      setOpen(true);
    };
    if (pending) show(pending.section);
    const onEvent = (e: Event) => show((e as CustomEvent<SectionId | undefined>).detail);
    window.addEventListener(EVENT, onEvent);
    return () => window.removeEventListener(EVENT, onEvent);
  }, []);

  const current = SECTIONS.find((s) => s.id === section) ?? SECTIONS[0];
  const context = React.useMemo(() => ({ setDirty, slot }), [slot]);

  // Edits that are not saved are not thrown away without asking.
  const mayLeave = () => !dirty || window.confirm("You have unsaved changes. Discard them?");

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !mayLeave()) return;
        if (!next) setDirty(false);
        setOpen(next);
      }}
    >
      <DialogContent className="flex h-[min(40rem,88vh)] max-w-4xl flex-col gap-0 overflow-hidden p-0 sm:rounded-xl">
        <div className="shrink-0 border-b px-5 py-3.5">
          <DialogTitle className="text-lg font-semibold">Settings</DialogTitle>
        </div>
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          <nav
            aria-label="Settings sections"
            className="flex shrink-0 gap-1 overflow-x-auto border-b p-2 md:w-52 md:flex-col md:overflow-visible md:border-b-0 md:border-r"
          >
            {SECTIONS.map((s) => {
              const Icon = s.icon;
              const active = s.id === current.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={() => {
                    if (active || !mayLeave()) return;
                    setDirty(false);
                    setSection(s.id);
                  }}
                  className={cn(
                    "flex items-center gap-2.5 whitespace-nowrap rounded-md px-3 py-2 text-left text-sm",
                    active
                      ? "bg-gray-100 font-medium text-gray-900 dark:bg-gray-800 dark:text-gray-100"
                      : "text-gray-600 hover:bg-gray-50 dark:text-gray-400 dark:hover:bg-gray-800/60",
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {s.label}
                  {active && dirty && (
                    <span
                      role="img"
                      aria-label="Unsaved changes"
                      title="Unsaved changes"
                      className="ml-auto h-2 w-2 rounded-full bg-amber-500"
                    />
                  )}
                </button>
              );
            })}
          </nav>
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <SettingsSectionContext.Provider value={context}>
              <div className="min-h-0 flex-1 overflow-y-auto p-5">
                <React.Fragment key={current.id}>{current.render()}</React.Fragment>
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
