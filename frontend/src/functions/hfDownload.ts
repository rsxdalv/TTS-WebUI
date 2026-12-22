/**
 * "A model is being downloaded" for the generate pages. The Go core reports the Hugging Face cache's *.incomplete files that
 * were written to in the last seconds (GET /api/go-data/hf-cache/downloading); a first-use download shows up there whichever
 * engine runs it. The speed is worked out here from one read to the next; a file's total is there only when the core could
 * learn it from the Hub (never for a private or gated model, or offline).
 */

export type HfFile = {
  repo: string;
  bytes: number;
  modified: number;
  /** Tells a file apart from one read to the next. */
  id?: string;
  /** false: `bytes` may run ahead of what has arrived, so no speed is worked out from it. */
  exact?: boolean;
  /** The finished size, when known. */
  total?: number;
};

export type HfDownloading = {
  downloading: boolean;
  bytes: number;
  files: HfFile[];
  /** Bytes per second, added by watchDownloads once it has two reads to compare. */
  rate?: number;
};

export const HF_DOWNLOADING_PATH = "/api/go-data/hf-cache/downloading";

const UNITS = ["B", "KiB", "MiB", "GiB", "TiB"];

export const formatBytes = (n: number): string => {
  let v = Math.max(0, n);
  let i = 0;
  while (v >= 1024 && i < UNITS.length - 1) {
    v /= 1024;
    i++;
  }
  return `${i === 0 ? v : v.toFixed(1)} ${UNITS[i]}`;
};

const RATE_WINDOW_MS = 8000;

/**
 * The download speed over the last few reads. Each file is compared only with itself, so a file that finishes or a new one that
 * starts does not show as a jump; null until some file has been seen twice.
 */
export const rateMeter = () => {
  let seen: { at: number; bytes: Map<string, number> }[] = [];
  return (d: HfDownloading, now: number): number | null => {
    const bytes = new Map(d.files.filter((f) => f.id && f.exact !== false).map((f) => [`${f.repo}/${f.id}`, f.bytes]));
    seen = seen.filter((s) => now - s.at <= RATE_WINDOW_MS);
    let rate: number | null = null;
    for (const [file, n] of bytes) {
      const first = seen.find((s) => s.bytes.has(file));
      if (!first || now - first.at < 500) continue;
      rate = (rate ?? 0) + (Math.max(0, n - first.bytes.get(file)!) * 1000) / (now - first.at);
    }
    seen.push({ at: now, bytes });
    return rate;
  };
};

/** How far the files now downloading are, or null unless every one of them has a total. */
const progressOf = (files: HfFile[]) => {
  if (!files.every((f) => f.total && f.total >= f.bytes)) return null;
  const done = files.reduce((n, f) => n + f.bytes, 0);
  const total = files.reduce((n, f) => n + f.total!, 0);
  return { done, total, percent: Math.floor((done * 100) / total) };
};

/** The sentence under Generate; "" when nothing is downloading. */
export const downloadingText = (d: HfDownloading | null): string => {
  if (!d?.downloading || d.files.length === 0) return "";
  const repos = [...new Set(d.files.map((f) => f.repo))];
  const what = repos.length === 1 ? repos[0] : `${repos.length} models`;
  const speed = d.rate === undefined ? "" : `, ${formatBytes(Math.round(d.rate))}/s`;
  const p = progressOf(d.files);
  // a model is often several files, so a total is that of what is downloading now, and says so
  const scope = d.files.length === 1 ? "current file" : `${d.files.length} files in progress`;
  const amount = p ? `${scope}: ${formatBytes(p.done)} of ${formatBytes(p.total)}, ${p.percent}%` : `${formatBytes(d.bytes)} so far`;
  return `Downloading ${what} (${amount}${speed}). This happens once; generation continues when it is done.`;
};

const FIRST_POLL_MS = 800;

/**
 * Reads the download list while something runs, until the returned function is called. The first read waits a moment: a quick
 * call (a dropdown refresh, a timer's tick) is over before it and asks nothing. A failed read leaves the last answer as it was;
 * the notice is a hint, never a blocker.
 */
export const watchDownloads = (
  read: (signal: AbortSignal) => Promise<HfDownloading>,
  onState: (d: HfDownloading) => void,
  everyMs = 2000
): (() => void) => {
  const ctl = new AbortController();
  const rate = rateMeter();
  const poll = () =>
    read(ctl.signal).then(
      (d) => {
        if (ctl.signal.aborted) return;
        const r = rate(d, Date.now());
        onState(r === null ? d : { ...d, rate: r });
      },
      () => {}
    );
  const first = setTimeout(poll, FIRST_POLL_MS);
  const timer = setInterval(poll, everyMs);
  return () => {
    ctl.abort();
    clearTimeout(first);
    clearInterval(timer);
  };
};
