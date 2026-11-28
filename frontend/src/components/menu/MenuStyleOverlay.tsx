import React from "react";
import { MENU_STYLES, setMenuStyle, useMenuStyle } from "./menuStyle";

/**
 * A floating switch for the menu layout, to compare them on the same page.
 * Temporary: it goes with the layouts that lose.
 */
export const MenuStyleOverlay = () => {
  const style = useMenuStyle();
  const [open, setOpen] = React.useState(false);
  const current = MENU_STYLES.find((s) => s.id === style)!;
  return (
    <div className="fixed bottom-4 right-4 z-50 text-sm">
      {open && (
        <fieldset className="mb-2 w-64 rounded-md border bg-white p-3 shadow-lg dark:bg-gray-900">
          <legend className="px-1 font-medium">Menu layout</legend>
          {MENU_STYLES.map((s) => (
            <label
              key={s.id}
              className="flex cursor-pointer items-start gap-2 rounded px-1 py-1 hover:bg-gray-100 dark:hover:bg-gray-800"
            >
              <input
                type="radio"
                name="menu-layout"
                className="mt-1"
                checked={style === s.id}
                onChange={() => setMenuStyle(s.id)}
              />
              <span>
                <span className="block font-medium">{s.label}</span>
                <span className="block text-xs text-gray-500">{s.hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
      )}
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="ml-auto block rounded-full border bg-white px-3 py-1.5 shadow-md hover:bg-gray-100 dark:bg-gray-900 dark:hover:bg-gray-800"
      >
        Menu: {current.label}
      </button>
    </div>
  );
};
