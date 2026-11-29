// NoticeBell: the bell in the header, a tiny inbox. It holds what the launcher and
// the pages want the user to know (see inbox.ts) so none of it sits in the page's
// fold. The badge counts what has not been opened yet; opening the bell marks it
// read, and an item stays in the list until whatever posted it takes it back.
import { useEffect, useRef, useState } from "react";
import { client } from "./client";
import { removeItem, setItem, useInbox } from "./inbox";
import { MigrationNotice, type NoticeAnswer } from "./Notice";

const SEEN = "tts-webui-inbox-seen";

function readSeen(): string[] {
  try {
    const a = JSON.parse(localStorage.getItem(SEEN) ?? "[]");
    return Array.isArray(a) ? a.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function writeSeen(a: string[]) {
  try {
    localStorage.setItem(SEEN, JSON.stringify(a.slice(-50)));
  } catch {
    // private window: items count as new again after a reload
  }
}

const tones = {
  warn: "border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200",
  info: "border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-sky-900 dark:text-sky-200",
} as const;

export function NoticeBell() {
  const items = useInbox();
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState<string[]>(readSeen);
  const root = useRef<HTMLDivElement>(null);

  // The launcher's own notice: an install on the old env, or one with a legacy-backup/.
  useEffect(() => {
    client("/api/app/notice")
      .then((r) => (r.ok ? r.json() : null))
      .then((a: NoticeAnswer | null) => {
        if (a?.text && (a.legacy || a.backup)) {
          setItem({
            key: "migration",
            rev: a.legacy ? "legacy" : "backup",
            tone: "warn",
            title: a.legacy ? "Old Python environment" : "Old environment saved",
            body: <MigrationNotice n={a} />,
          });
        } else {
          removeItem("migration");
        }
      })
      .catch(() => removeItem("migration"));
  }, []);

  const id = (i: { key: string; rev: string }) => `${i.key}@${i.rev}`;
  const unread = items.filter((i) => !seen.includes(id(i))).length;

  // Opening the bell is reading what is in it.
  useEffect(() => {
    if (!open) return;
    const fresh = items.map(id).filter((x) => !seen.includes(x));
    if (fresh.length === 0) return;
    const next = [...seen, ...fresh];
    setSeen(next);
    writeSeen(next);
  }, [open, items, seen]);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <div className="relative" ref={root}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={unread > 0 ? `Notifications, ${unread} new` : "Notifications"}
        title="Notifications"
        className="relative rounded-lg p-2 bg-gray-200 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-300 dark:hover:bg-gray-700 cursor-pointer"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5" aria-hidden="true">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M14.857 17.082a23.848 23.848 0 0 0 5.454-1.31A8.967 8.967 0 0 1 18 9.75V9A6 6 0 0 0 6 9v.75a8.967 8.967 0 0 1-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 0 1-5.714 0m5.714 0a3 3 0 1 1-5.714 0"
          />
        </svg>
        {unread > 0 && (
          <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-red-600 text-white text-[10px] leading-4 text-center font-medium">
            {unread}
          </span>
        )}
      </button>
      {/* Always mounted, only hidden: an update that runs inside it must not stop when the bell closes. */}
      {(
        <div
          role="dialog"
          aria-label="Notifications"
          hidden={!open}
          className={`${open ? "flex" : "hidden"} absolute right-0 mt-2 z-40 w-96 max-w-[calc(100vw-2rem)] max-h-[70vh] overflow-auto rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-lg p-2 flex-col gap-2`}
        >
          {items.length === 0 && open && (
            <p className="p-3 text-sm text-gray-500 dark:text-gray-400">Nothing to report.</p>
          )}
          {items.map((i) =>
            i.bare ? (
              <div key={i.key}>{i.body}</div>
            ) : (
            <div key={i.key} className={`p-3 rounded-lg border text-sm ${tones[i.tone]}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="font-medium">{i.title}</div>
                {i.dismissable && (
                  <button
                    type="button"
                    className="shrink-0 -mt-1 -mr-1 px-2 py-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                    aria-label={`Clear: ${i.title}`}
                    title="Clear"
                    onClick={() => removeItem(i.key)}
                  >
                    ×
                  </button>
                )}
              </div>
              <div className="mt-1">{i.body}</div>
            </div>
            ),
          )}
        </div>
      )}
    </div>
  );
}
