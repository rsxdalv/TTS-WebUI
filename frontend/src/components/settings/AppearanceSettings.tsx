import React from "react";
import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react";
import { resolveTheme, useTheme, type ThemePreference } from "@/lib/theme";
import { cn } from "../../lib/utils";

const OPTIONS: { id: ThemePreference; label: string; hint: string; icon: typeof SunIcon }[] = [
  { id: "light", label: "Light", hint: "Light backgrounds, dark text", icon: SunIcon },
  { id: "dark", label: "Dark", hint: "Dark backgrounds, light text", icon: MoonIcon },
  { id: "system", label: "System", hint: "Follows your operating system", icon: MonitorIcon },
];

/** The color theme; the choice is remembered in this browser and the Gradio frames follow what is drawn. */
export const AppearanceSettings = () => {
  const { preference, setTheme } = useTheme();
  return (
    <div className="flex w-full max-w-2xl flex-col gap-4">
      <div>
        <h2 className="text-lg font-semibold">Appearance</h2>
        <p className="text-sm text-muted-foreground">
          The color theme. It applies at once and is remembered in this browser.
          {/* Always shown, so choosing System does not move the options below. */} The system currently
          asks for {resolveTheme("system")}.
        </p>
      </div>
      <fieldset className="grid gap-2 sm:grid-cols-3">
        <legend className="sr-only">Theme</legend>
        {OPTIONS.map(({ id, label, hint, icon: Icon }) => (
          <label
            key={id}
            className={cn(
              "flex cursor-pointer items-start gap-3 rounded-md border bg-card p-3 hover:bg-gray-50 dark:hover:bg-gray-800/60",
              preference === id && "border-gray-900 dark:border-gray-300",
            )}
          >
            <input
              type="radio"
              name="theme"
              className="mt-1"
              checked={preference === id}
              onChange={() => setTheme(id)}
            />
            <span>
              <span className="flex items-center gap-1.5 font-medium">
                <Icon className="h-4 w-4" />
                {label}
              </span>
              <span className="block text-sm text-muted-foreground">{hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
    </div>
  );
};
