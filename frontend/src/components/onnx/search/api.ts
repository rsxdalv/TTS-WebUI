import type { Filters } from "./types";

/** The catalog is part of this app's Go server (relayed from the control API). A standalone `go run ./cmd/onnx-models` can be typed in the field instead. */
export const DEFAULT_SERVER = "/api/go-data/onnx/catalog";

export const getJson = async <T,>(url: string, signal?: AbortSignal): Promise<T> => {
  const response = await fetch(url, { signal });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error ?? `${response.status}`);
  return body as T;
};

/** The query string of /models: empty values are left out. */
export const searchParams = (f: Filters, page: number, pageSize: number): URLSearchParams => {
  const params = new URLSearchParams({
    q: f.q,
    task: f.task,
    origin: f.origin,
    family: f.family,
    lang: f.lang,
    license: f.license,
    min_mb: f.minMb,
    max_mb: f.maxMb,
    sort: f.sort,
    limit: String(pageSize),
    offset: page > 0 ? String(page * pageSize) : "",
    live: f.live ? "true" : "",
    runnable: f.runnable ? "true" : "",
    stack: f.stack ? "true" : "",
  });
  for (const [k, v] of [...params]) if (!v) params.delete(k);
  return params;
};
