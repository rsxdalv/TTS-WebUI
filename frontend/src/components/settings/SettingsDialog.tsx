import React from "react";
import { FolderCogIcon, LayoutPanelLeftIcon, PaletteIcon, ServerIcon } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "../../lib/utils";
import { AppearanceSettings } from "./AppearanceSettings";
import { MenuLayoutSettings } from "./MenuLayoutSettings";
import { ModelLocationSettings } from "./ModelLocationSettings";
import { ServerSettings } from "./ServerSettings";

/**
 * The Settings window of the sidebar layout: a floating dialog with the
 * sections on the left and the chosen one on the right (the way Open WebUI
 * does it). Opened from the sidebar's Settings button, or by the palette.
 * A new section is one more entry in SECTIONS; its id is the last part of its
 * page path (/settings/<id>), which is how the palette finds it.
 */
const SECTIONS = [
  { id: "appearance", label: "Appearance", icon: PaletteIcon, render: () => <AppearanceSettings /> },
  { id: "menu-layout", label: "Menu layout", icon: LayoutPanelLeftIcon, render: () => <MenuLayoutSettings /> },
  { id: "server", label: "Server settings", icon: ServerIcon, render: () => <ServerSettings /> },
  { id: "model-location", label: "Model location", icon: FolderCogIcon, render: () => <ModelLocationSettings /> },
] as const;

export type SectionId = (typeof SECTIONS)[number]["id"];

/** The section a /settings/<id> path stands for, if there is one. */
export const sectionOfPath = (href: string): SectionId | undefined =>
  SECTIONS.find((s) => href === `/settings/${s.id}`)?.id;

const EVENT = "tts-webui-settings";

export const openSettings = (section?: SectionId) =>
  window.dispatchEvent(new CustomEvent<SectionId | undefined>(EVENT, { detail: section }));

export const SettingsDialog = () => {
  const [open, setOpen] = React.useState(false);
  const [section, setSection] = React.useState<SectionId>(SECTIONS[0].id);

  React.useEffect(() => {
    const show = (e: Event) => {
      const wanted = (e as CustomEvent<SectionId | undefined>).detail;
      if (wanted && SECTIONS.some((s) => s.id === wanted)) setSection(wanted);
      setOpen(true);
    };
    window.addEventListener(EVENT, show);
    return () => window.removeEventListener(EVENT, show);
  }, []);

  const current = SECTIONS.find((s) => s.id === section) ?? SECTIONS[0];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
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
                  onClick={() => setSection(s.id)}
                  className={cn(
                    "flex items-center gap-2.5 whitespace-nowrap rounded-md px-3 py-2 text-left text-sm",
                    active
                      ? "bg-gray-100 font-medium text-gray-900 dark:bg-gray-800 dark:text-gray-100"
                      : "text-gray-600 hover:bg-gray-50 dark:text-gray-400 dark:hover:bg-gray-800/60",
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {s.label}
                </button>
              );
            })}
          </nav>
          <div className="min-h-0 flex-1 overflow-y-auto p-5">{current.render()}</div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
