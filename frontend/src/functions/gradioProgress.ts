/**
 * gr.Progress for the React pages. A call to /api/gradio/<name> answers once, at the end, so the Go core keeps what the engine
 * reports meanwhile under an id the page sends with the call (core/react_ui_backend/gradio/progress.go). The id is this tab's,
 * random, so one visitor does not read another's: a description may quote what is being generated.
 */

export const PROGRESS_HEADER = "X-Progress-Id";

export type GradioProgress = {
  running: boolean;
  /** 0 to 1; null when the engine gave none. */
  fraction: number | null;
  desc: string;
};

// getRandomValues also works on a plain http LAN address, where randomUUID does not exist
const tabId = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

export const progressPath = () => `/api/go-data/gradio-progress?id=${tabId}`;

/** fetch, naming the call's progress when it goes to an engine through /api/gradio. Anything else is passed on as it is. */
export const gradioFetch = (url: string, init?: RequestInit): Promise<Response> =>
  url.startsWith("/api/gradio/")
    ? fetch(url, { ...init, headers: { ...(init?.headers as Record<string, string> | undefined), [PROGRESS_HEADER]: tabId } })
    : fetch(url, init);

/** "45% · Sampling"; "" when the engine reports nothing. */
export const progressText = (p: GradioProgress | null): string => {
  if (!p?.running) return "";
  const percent = p.fraction === null ? "" : `${Math.floor(p.fraction * 100)}%`;
  return [percent, p.desc].filter(Boolean).join(" · ");
};

/** Seconds as "0:07", "12:30" or "1:02:03". */
export const elapsedText = (seconds: number): string => {
  const s = Math.max(0, Math.floor(seconds));
  const two = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(s / 3600);
  return h ? `${h}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
};
