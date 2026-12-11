/** How the searcher writes sizes. */
import type { RepoFiles } from "./types";

/** The text of a Hugging Face repo's file list (the detail panel). */
export const repoFilesText = (r: RepoFiles): string => {
  const lines = r.files.map((f) => `${(f.size / (1 << 20)).toFixed(1).padStart(8)} MB  ${f.path}${f.sha256 ? `  sha256:${f.sha256.slice(0, 12)}…` : ""}`);
  return `${r.files.length} files, ${r.total_mb.toFixed(0)} MB in all (every file of the repo, not only the ONNX ones)\n\n${lines.join("\n")}`;
};
