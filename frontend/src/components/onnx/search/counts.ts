import type { Entry } from "./types";

const compact = new Intl.NumberFormat("en-US", { notation: "compact" });

/** 1834221 -> "1.8M", 939120 -> "939K". */
export const formatCount = (n: number) => compact.format(n || 0);

export const isHuggingFace = (e: Pick<Entry, "origin">) => e.origin === "huggingface";

const NOT_COMPARABLE = "GitHub and Hugging Face count differently, so don't compare across sources.";

/** The hover text of a row's source icon. */
export const sourceHint = (e: Pick<Entry, "origin">) =>
  `${isHuggingFace(e) ? "From Hugging Face; downloads are Hugging Face's count." : "From GitHub (sherpa-onnx releases); downloads are the release file's count."} ${NOT_COMPARABLE}`;

/** The hover text of a download count: the exact number and what was counted. */
export const downloadsHint = (e: Pick<Entry, "origin" | "downloads">) =>
  `${(e.downloads || 0).toLocaleString("en-US")} ${isHuggingFace(e) ? "Hugging Face" : "GitHub release"} downloads. ${NOT_COMPARABLE}`;
