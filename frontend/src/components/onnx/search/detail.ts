import React from "react";
import { errorText } from "../../../functions/goData";
import { getJson } from "./api";
import { repoFilesText } from "./size";
import type { Entry, RepoFiles } from "./types";

export type Detail = { name: string; text: string };

/** The next step for an entry: a sherpa-onnx file gets a pin.go snippet, a Hugging Face repo its list of files. */
export const fetchDetail = async (base: string, e: Entry, signal?: AbortSignal): Promise<Detail> => {
  if (e.origin === "huggingface") {
    const r = await getJson<RepoFiles>(`${base}/files?name=${encodeURIComponent(e.name)}`, signal);
    return { name: e.name, text: repoFilesText(r) };
  }
  const response = await fetch(`${base}/pin?name=${encodeURIComponent(e.name)}`, { signal });
  const text = await response.text();
  if (!response.ok) throw new Error(text);
  return { name: e.name, text };
};

/** The detail asked for from a row's own button, shown by DetailPanel. */
export const useDetail = (base: string, onError: (message: string) => void) => {
  const [detail, setDetail] = React.useState<Detail | null>(null);
  const openDetail = async (e: Entry) => {
    try {
      setDetail(await fetchDetail(base, e));
    } catch (err) {
      onError(errorText(err));
    }
  };
  return { detail, openDetail, closeDetail: () => setDetail(null) };
};
