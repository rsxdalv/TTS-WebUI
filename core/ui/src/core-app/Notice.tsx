// MigrationNotice: what an install on the old env (or one with a legacy-backup/)
// is told, with the buttons that move it to the new layout and back. It is an item
// of the bell in the header (NoticeBell), so it stays reachable after it was read.
import { useState } from "react";
import { client } from "./client";

export interface NoticeAnswer {
  legacy: boolean;
  backup?: boolean;
  text?: string;
  url?: string;
}

export function MigrationNotice({ n }: { n: NoticeAnswer }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
        "Restore from backup moves everything back.\n\nStop the app first.",
    );
    if (ok) void move("migrate");
  };

  const btn =
    "px-3 py-1 rounded border border-amber-700/40 bg-white/60 dark:bg-black/20 hover:bg-white dark:hover:bg-black/40 disabled:opacity-50";
  return (
    <>
      <div>
        {n.text}{" "}
        {n.url && (
          <a href={n.url} target="_blank" rel="noreferrer" className="underline">
            Migration guide
          </a>
        )}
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
    </>
  );
}
