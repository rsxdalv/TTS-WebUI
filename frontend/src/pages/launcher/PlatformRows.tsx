// PlatformRows: the disk rows of the Platforms page. They show what the uv
// platform (uv, Python, git, ffmpeg) and the wheel cache take on disk and remove
// them, so an install can be started again from nothing.
import { useCallback, useEffect, useState } from "react";
import { client } from "./client";
import { Badge, Button, Card, Section, kit } from "../../components/kit";
import { cn } from "../../lib/utils";

interface Row {
  path: string;
  exists: boolean;
  size_bytes: number;
}

interface Storage {
  uv: Row;
  cache: Row;
  venvs: string[];
  app_running: boolean;
}

type Action = "uv" | "cache";

function human(n: number): string {
  if (n >= 1 << 30) return `${(n / (1 << 30)).toFixed(1)} GB`;
  if (n >= 1 << 20) return `${(n / (1 << 20)).toFixed(0)} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}

// What the filter box of the page matches for each row (besides the row's own name).
const UV_WORDS = "disk storage uv platform python git ffmpeg";
const CACHE_WORDS = "disk storage wheel cache packages torch";

const ROWS: { key: Action; name: string; what: string; words: string; verb: string }[] = [
  {
    key: "uv",
    name: "uv platform",
    what: "uv, Python 3.10, git and ffmpeg that the engines run on. Installed again by the next engine install.",
    words: UV_WORDS,
    verb: "Uninstall",
  },
  {
    key: "cache",
    name: "Wheel cache",
    what: "Downloaded packages (torch and the rest), shared by every engine. Clearing it makes the next install download them again.",
    words: CACHE_WORDS,
    verb: "Clear cache",
  },
];

export function PlatformRows({
  installing,
  onChanged,
  filter = "",
  readOnly = false,
}: {
  // installing is true while this page runs an install or uninstall.
  installing: boolean;
  onChanged: () => void;
  // filter is the page's search text: rows that do not match it are not drawn.
  filter?: string;
  // readOnly: this port cannot read or change the disk (the launcher does): both rows are drawn, disabled.
  readOnly?: boolean;
}) {
  const [st, setSt] = useState<Storage | null>(null);
  const [confirm, setConfirm] = useState<Action | null>(null);
  const [working, setWorking] = useState<Action | null>(null);
  const [message, setMessage] = useState<string>("");

  const load = useCallback(async () => {
    try {
      const r = await client("/api/ext/storage");
      if (r.ok) setSt((await r.json()) as Storage);
    } catch {
      // the page's own list shows connection problems
    }
  }, []);

  // Sizes change when an install ends, so look again then.
  useEffect(() => {
    if (!installing && !readOnly) void load();
  }, [installing, load, readOnly]);

  const run = async (a: Action) => {
    setConfirm(null);
    setWorking(a);
    setMessage("");
    try {
      const path = a === "uv" ? "/api/ext/storage/uv/uninstall" : "/api/ext/storage/cache/clear";
      const r = await client(path, { method: "POST" });
      const body = (await r.json()) as { ok?: boolean; log?: string[]; error?: string };
      setMessage(r.ok ? (body.log ?? []).join("\n") : `Not done: ${body.error ?? `HTTP ${r.status}`}`);
    } catch (e: unknown) {
      setMessage(`Error: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setWorking(null);
      await load();
      onChanged();
    }
  };

  if (!readOnly && !st) return null;
  const q = filter.trim().toLowerCase();
  const rows = ROWS.filter((r) => (readOnly || st![r.key].exists) && (!q || r.words.includes(q)));
  if (!rows.length && !message) return null;

  const uvBlock = !st
    ? ""
    : st.app_running
      ? "Stop the app first: its Python lives here."
      : st.venvs.length > 0
        ? `Engines use it: ${st.venvs.join(", ")}. Uninstall them first.`
        : "";
  const disabled = readOnly || installing || working !== null;

  return (
    <Section title="Disk" description={readOnly ? "Sizes are read, and space is freed, on the control port." : "What the platforms take, and a way to free it."}>
      {rows.map((r) => {
        const info = readOnly ? null : st![r.key];
        const blocked = r.key === "uv" ? uvBlock : "";
        return (
          <Card key={r.key} className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
              <div className="flex items-center gap-2 py-0.5">
                <h3 className={cn("font-semibold", kit.ink)}>{r.name}</h3>
                {info && <Badge tone="info">{human(info.size_bytes)}</Badge>}
              </div>
              <div className="ml-auto flex gap-2">
                {confirm === r.key ? (
                  <>
                    <Button variant="danger" onClick={() => run(r.key)}>
                      {r.verb}: sure?
                    </Button>
                    <Button onClick={() => setConfirm(null)}>Cancel</Button>
                  </>
                ) : (
                  <Button
                    variant="danger"
                    disabled={disabled || !!blocked}
                    title={readOnly ? "Done on the control port" : blocked || undefined}
                    onClick={() => setConfirm(r.key)}
                  >
                    {working === r.key ? "Working…" : r.verb}
                  </Button>
                )}
              </div>
            </div>
            <p className={kit.prose}>{r.what}</p>
            {blocked && <p className="text-xs font-medium text-amber-800 dark:text-amber-300">{blocked}</p>}
            {info && <p className={cn("break-all text-xs", kit.muted)}>{info.path}</p>}
          </Card>
        );
      })}
      {message && <pre className="whitespace-pre-wrap rounded-lg bg-gray-900 p-3 text-xs text-gray-100">{message}</pre>}
    </Section>
  );
}
