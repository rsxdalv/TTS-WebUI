import React from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { getNotices, putNotice, type NoticeState, type StoredNotices } from "./noticeApi";
import { closeActionOf, loadLater, pickNotice, saveLater } from "./noticeState";
import { onReopen, takePendingReopen, useRegisteredNotices, type NoticeActions } from "./registry";
import "./builtin";
import { usePrivilegesAnswer } from "../../functions/privileges";

// What is stored, kept for the life of the page: the shell remounts on each page change.
let stored: Promise<StoredNotices> | null = null;
const storedNotices = (): Promise<StoredNotices> => (stored ??= getNotices().catch(() => ({})));

/**
 * Opens the registered notices (registry.ts), one at a time, in a dialog.
 * Mounted once, in the app shell (Template). A notice that is stored, or
 * postponed with "later" in this tab, is skipped. When the stored state cannot
 * be read, every notice counts as not yet seen. Nothing opens for a share-link
 * visitor.
 */
export const NoticeHost = () => {
  const all = useRegisteredNotices();
  const [skip, setSkip] = React.useState<Set<string> | null>(null);
  const [activeId, setActiveId] = React.useState<string | null>(null);
  const [forced, setForced] = React.useState<string | null>(() => takePendingReopen());
  const later = React.useRef<Set<string>>(loadLater());
  // The notices speak to the person who runs the app, so a share-link visitor gets none. Nothing opens until
  // it is known who this is.
  const answer = usePrivilegesAnswer();
  const owner = answer !== null && !answer.privileges?.visitor;

  React.useEffect(() => {
    let alive = true;
    void storedNotices().then((s) => alive && setSkip(new Set([...Object.keys(s), ...later.current])));
    return () => {
      alive = false;
    };
  }, []);

  React.useEffect(
    () =>
      onReopen((id) => {
        setForced(id);
        setActiveId(null);
      }),
    [],
  );

  const remember = React.useCallback((id: string, state: NoticeState) => {
    setSkip((prev) => new Set(prev).add(id));
    void storedNotices().then((s) => {
      s[id] = { state, at: new Date().toISOString() };
    });
    putNotice(id, state).catch((e) => console.warn(`notice ${id} was not stored`, e));
  }, []);

  // The next notice, when none is open. A once-notice is stored the moment it opens.
  React.useEffect(() => {
    if (!owner || activeId || !skip) return;
    const next = pickNotice(all, skip, forced);
    if (!next) return;
    setActiveId(next.id);
    if (next.once && next.id !== forced) remember(next.id, "dismissed");
  }, [owner, all, skip, activeId, forced, remember]);

  const active = all.find((n) => n.id === activeId);

  const close = React.useCallback(
    (action: "dismiss" | "later" | "done" | "none") => {
      if (!active) return;
      if (action === "dismiss") remember(active.id, "dismissed");
      else if (action === "done") remember(active.id, "done");
      else if (action === "later") {
        later.current.add(active.id);
        saveLater(later.current);
        setSkip((prev) => new Set(prev).add(active.id));
      }
      if (forced === active.id) setForced(null);
      setActiveId(null);
    },
    [active, forced, remember],
  );

  if (!active) return null;
  const actions: NoticeActions = {
    dismiss: () => close("dismiss"),
    later: () => close("later"),
    done: () => close("done"),
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (open) return;
        // Reopened by hand: the X just closes. Otherwise it is the notice's own default.
        close(forced === active.id ? "none" : closeActionOf(active));
      }}
    >
      <DialogContent
        className="flex max-h-[88vh] max-w-2xl flex-col gap-4 overflow-y-auto sm:rounded-xl"
        {...(active.description ? {} : { "aria-describedby": undefined })}
      >
        <div className="flex flex-col gap-1 pr-6">
          <DialogTitle className="text-lg font-semibold">{active.title}</DialogTitle>
          {active.description && <DialogDescription>{active.description}</DialogDescription>}
        </div>
        {active.render(actions)}
      </DialogContent>
    </Dialog>
  );
};
