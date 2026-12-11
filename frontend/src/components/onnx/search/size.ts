/** How the searcher writes sizes. */
import type { RepoFiles } from "./types";

/**
 * A size short enough for a column, with its own unit: "643 KB", "55 MB", "1.2 GB" (binary units, like the rest of
 * the app). One decimal only below 10, and never four digits: 1000 MB is "1 GB".
 */
export const formatSize = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes < 0) return "?";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  let v = bytes;
  while (v >= 999.5 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  const shown = i > 0 && v < 9.95 ? Number(v.toFixed(1)) : Math.round(v);
  return `${shown} ${units[i]}`;
};

/** The text of a Hugging Face repo's file list (the detail panel). */
export const repoFilesText = (r: RepoFiles): string => {
  const lines = r.files.map((f) => `${formatSize(f.size).padStart(8)}  ${f.path}${f.sha256 ? `  sha256:${f.sha256.slice(0, 12)}…` : ""}`);
  return `${r.files.length} files, ${formatSize(r.total_bytes)} in all (every file of the repo, not only the ONNX ones)\n\n${lines.join("\n")}`;
};
