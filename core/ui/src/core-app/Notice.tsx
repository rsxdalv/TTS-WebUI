// Notice: the line an install on the old env sees on every page, with the two
// buttons that move it to the new layout and back.
import { useEffect, useState } from "react";
import { client } from "./client";

interface NoticeAnswer {
  legacy: boolean;
  backup?: boolean;
  text?: string;
  url?: string;
}

// The two notices are dismissed separately and the choice is kept in this browser:
// dismissing the "old environment" offer does not hide the "restore" one that follows
// a migration.
const dismissKey = (n: NoticeAnswer) => `tts-webui-notice-dismissed-${n.legacy ? "legacy" : "backup"}`;

function readDismissed(key: string): boolean {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

export function Notice() {
  const [n, setN] = useState<NoticeAnswer | null>(null);
  const [gone, setGone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    client("/api/app/notice")
      .then((r) => (r.ok ? r.json() : null))
      .then((a: NoticeAnswer | null) => {
        setN(a);
        setGone(a ? readDismissed(dismissKey(a)) : false);
      })
      .catch(() => setN(null));
  }, []);

  const dismiss = () => {
    if (n) {
      try {
        localStorage.setItem(dismissKey(n), "1");
      } catch {
        // private window: it stays hidden until the page is reloaded
      }
    }
    setGone(true);
  };

  // Both moves change which steps the page shows, so a reload shows the new state.
  const move = async (action: "migrate" | "restore") => {
    setBusy(true);
    setError(null);
    try {
      const r = await client(`/api/app/${action}`, { method: "POST" });
      if (!r.ok) throw new Error((await r.text()).trim() || `HTTP ${r.status}`);
      window.location.reload();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  const onMigrate = () => {
    const ok = window.confirm(
      "Move the old Python environment (installer_files/ and its markers) into legacy-backup/?\n\n" +
        "Your outputs, voices, favorites, models and settings stay where they are. " +
        "Afterwards the Gradio host and each engine are installed again from the Extensions page. " +
        "Restore from backup moves everything back.\n\nStop the app first."
    );
    if (ok) void move("migrate");
  };

  if (!n?.text || (!n.legacy && !n.backup) || gone) return null;
  const btn =
    "px-3 py-1 rounded border border-amber-700/40 bg-white/60 dark:bg-black/20 hover:bg-white dark:hover:bg-black/40 disabled:opacity-50";
  return (
    <div className="mb-6 p-4 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 text-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          {n.text}{" "}
          {n.url && (
            <a href={n.url} target="_blank" rel="noreferrer" className="underline">
              Migration guide
            </a>
          )}
        </div>
        <button
          type="button"
          className="shrink-0 -mt-1 -mr-1 px-2 py-1 rounded hover:bg-amber-100 dark:hover:bg-amber-900/50"
          aria-label="Dismiss this notice"
          title="Dismiss (kept in this browser)"
          onClick={dismiss}
        >
          ×
        </button>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {n.legacy && (
          <button className={btn} disabled={busy} onClick={onMigrate}>
            Migrate with backup
          </button>
        )}
        {!n.legacy && n.backup && (
          <button className={btn} disabled={busy} onClick={() => void move("restore")}>
            Restore from backup
          </button>
        )}
      </div>
      {error && <div className="mt-2 text-red-700 dark:text-red-300">{error}</div>}
    </div>
  );
}
