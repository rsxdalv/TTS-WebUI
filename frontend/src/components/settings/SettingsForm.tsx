import React from "react";
import { createPortal } from "react-dom";
import { Button } from "../ui/button";
import { Label } from "../ui/label";
import { LauncherExtensionsLink } from "../LauncherExtensionsLink";

/**
 * What the Settings window gives the section it shows: a way to say that the
 * section has unsaved edits, and the strip under the scrolling area where the
 * save bar sits (so Save stays in view however long the form is).
 */
export const SettingsSectionContext = React.createContext<{
  setDirty: (dirty: boolean) => void;
  slot: HTMLElement | null;
  /** Switches to a sub-section of the section shown (Storage > audio.cpp); the window asks about unsaved edits first. */
  goTo: (sub: string) => void;
}>({ setDirty: () => {}, slot: null, goTo: () => {} });

/** Marks the section as having unsaved edits: the window shows a dot and asks before leaving. */
export const useReportDirty = (dirty: boolean) => {
  const { setDirty } = React.useContext(SettingsSectionContext);
  React.useEffect(() => {
    setDirty(dirty);
    return () => setDirty(false);
  }, [dirty, setDirty]);
};

/** One labelled field: the plain-language label, a hint, and the config key it writes. */
export const Field = ({
  id,
  label,
  hint,
  configKey,
  children,
}: {
  id: string;
  label: string;
  hint?: React.ReactNode;
  configKey?: string;
  children: React.ReactNode;
}) => (
  <div className="flex flex-col gap-1.5">
    <Label htmlFor={id} className="flex items-baseline gap-2">
      {label}
      {configKey && <code className="text-xs font-normal text-muted-foreground">{configKey}</code>}
    </Label>
    {children}
    {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
  </div>
);

/**
 * Save, Discard and what is wrong or still to do (an error, a problem with the
 * form, the restart a saved change needs), pinned under the form. It is drawn
 * in the window's strip, outside the scrolling area.
 */
export const SettingsSaveBar = ({
  dirty,
  busy,
  canSave,
  onSave,
  onDiscard,
  problems = [],
  error = "",
  restartNeeded = false,
}: {
  dirty: boolean;
  busy: boolean;
  canSave: boolean;
  onSave: () => void;
  onDiscard: () => void;
  problems?: string[];
  error?: string;
  /** Show the "restart the app" notice (once nothing is unsaved). */
  restartNeeded?: boolean;
}) => {
  const { slot } = React.useContext(SettingsSectionContext);
  const bar = (
    <div className="flex flex-col gap-2 border-t bg-background px-5 py-3">
      {error && (
        <div className="rounded-md border border-red-300 bg-red-50 p-2.5 text-sm text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-100">
          {error}
        </div>
      )}
      {problems.map((p) => (
        <p key={p} className="text-sm text-red-600">
          {p}
        </p>
      ))}
      {restartNeeded && !dirty && (
        <div className="rounded-md border border-green-300 bg-green-50 p-2.5 text-sm text-green-900 dark:border-green-800 dark:bg-green-950 dark:text-green-100">
          Saved. Restart the app to apply it: stop and start it again from the{" "}
          <LauncherExtensionsLink text="launcher" hash="" />.
        </div>
      )}
      <div className="flex items-center gap-3">
        <Button onClick={onSave} disabled={busy || !dirty || !canSave}>
          {busy ? "Saving…" : "Save"}
        </Button>
        <Button variant="outline" onClick={onDiscard} disabled={busy || !dirty}>
          Discard changes
        </Button>
        <span className="text-sm text-muted-foreground">
          {dirty ? "Unsaved changes" : "No unsaved changes"}
        </span>
      </div>
    </div>
  );
  return slot ? createPortal(bar, slot) : bar;
};
