/**
 * "A model is being downloaded" for the generate pages. The Go core reports the Hugging Face cache's *.incomplete files that
 * were written to in the last seconds (GET /api/go-data/hf-cache/downloading); a first-use download shows up there whichever
 * engine runs it. Only bytes so far are known: the total is not (it would take a call to the Hub).
 */

export type HfDownloading = {
  downloading: boolean;
  bytes: number;
  files: { repo: string; bytes: number; modified: number }[];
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

/** The sentence under Generate; "" when nothing is downloading. */
export const downloadingText = (d: HfDownloading | null): string => {
  if (!d?.downloading || d.files.length === 0) return "";
  const repos = [...new Set(d.files.map((f) => f.repo))];
  const what = repos.length === 1 ? repos[0] : `${repos.length} models`;
  return `Downloading ${what} (${formatBytes(d.bytes)} so far). This happens once; generation continues when it is done.`;
};
