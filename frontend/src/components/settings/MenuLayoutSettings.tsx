import React from "react";
import { cn } from "../../lib/utils";
import {
  DEFAULT_MENU_STYLE,
  MENU_STYLES,
  setMenuStyle,
  setSidebarCollapsed,
  useMenuStyle,
  useSidebarCollapsed,
} from "../menu/menuStyle";

/**
 * Which layout the navigation menu uses. The choice is kept in this browser
 * only. The layouts are being compared; the ones that lose will be removed
 * (src/components/menu/). Shown in the Settings window and on the
 * /settings/menu-layout page.
 */
export const MenuLayoutSettings = () => {
  const style = useMenuStyle();
  const collapsed = useSidebarCollapsed();
  return (
    <div className="flex w-full max-w-2xl flex-col gap-4">
      <div>
        <h2 className="text-lg font-semibold">Menu layout</h2>
        <p className="text-sm text-muted-foreground">
          How the menu is laid out. It applies at once and is remembered in this browser.
        </p>
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">Menu layout</legend>
        {MENU_STYLES.map((s) => (
          <label
            key={s.id}
            className={cn(
              "flex cursor-pointer items-start gap-3 rounded-md border bg-card p-3 hover:bg-gray-50 dark:hover:bg-gray-800/60",
              style === s.id && "border-gray-900 dark:border-gray-300",
            )}
          >
            <input
              type="radio"
              name="menu-layout"
              className="mt-1"
              checked={style === s.id}
              onChange={() => setMenuStyle(s.id)}
            />
            <span>
              <span className="block font-medium">
                {s.label}
                {s.id === DEFAULT_MENU_STYLE && (
                  <span className="ml-2 text-xs font-normal text-muted-foreground">default</span>
                )}
              </span>
              <span className="block text-sm text-muted-foreground">{s.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {style === "sidebar" && (
        <label className="flex cursor-pointer items-center gap-3 rounded-md border bg-card p-3">
          <input
            type="checkbox"
            checked={collapsed}
            onChange={(e) => setSidebarCollapsed(e.target.checked)}
          />
          <span>
            <span className="block font-medium">Fold the sidebar</span>
            <span className="block text-sm text-muted-foreground">
              Keeps only a thin rail; the button at the top of the sidebar does the same.
            </span>
          </span>
        </label>
      )}
    </div>
  );
};
