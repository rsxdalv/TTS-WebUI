import type { Filters } from "./types";

/** The catalog is part of this app's Go server (relayed from the control API). A standalone `go run ./cmd/onnx-models` can be set in Settings > ONNX catalog instead. */
export const DEFAULT_SERVER = "/api/go-data/onnx/catalog";

export const getJson = async <T,>(url: string, signal?: AbortSignal): Promise<T> => {
  const response = await fetch(url, { signal });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error ?? `${response.status}`);
  return body as T;
};

const dropEmpty = (params: URLSearchParams) => {
  for (const [k, v] of [...params]) if (!v) params.delete(k);
  return params;
};

/** The filters as a query string, as /models and /facets take them: empty values are left out. */
export const filterParams = (f: Filters): URLSearchParams =>
  dropEmpty(new URLSearchParams({
    q: f.q,
    task: f.task,
    origin: f.origin,
    family: f.family,
    lang: f.lang,
    license: f.license,
    license_known: f.licenseKnown ? "true" : "",
    precision: f.precision,
    streaming: f.streaming,
    min_mb: f.minMb,
    max_mb: f.maxMb,
    live: f.live ? "true" : "",
    runnable: f.runnable ? "true" : "",
    stack: f.stack ? "true" : "",
  }));

/** The query string of /models: the filters, the order and the page. */
export const searchParams = (f: Filters, page: number, pageSize: number): URLSearchParams => {
  const params = filterParams(f);
  if (f.sort) params.set("sort", f.sort);
  params.set("limit", String(pageSize));
  if (page > 0) params.set("offset", String(page * pageSize));
  return params;
};
