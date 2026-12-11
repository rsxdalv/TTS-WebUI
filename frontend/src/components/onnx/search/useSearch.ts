import React from "react";
import { errorText } from "../../../functions/goData";
import { getJson, searchParams } from "./api";
import { useCatalogServer } from "./catalogServer";
import { useSearchState } from "./urlState";
import { useFacets } from "./useFacets";
import type { Result } from "./types";

/** The search: which catalog, the filters and the page asked of it, and what it answered. */
export const useSearch = () => {
  const [server, setServerState] = useCatalogServer();
  const { filters, update, page, setPage, pageSize, setPageSize } = useSearchState();
  const [result, setResult] = React.useState<Result | null>(null);
  const [error, setError] = React.useState("");
  const [reload, setReload] = React.useState(0);

  const base = server.trim().replace(/\/+$/, "");
  const facets = useFacets(base, filters, reload);

  const setServer = React.useCallback(
    (s: string) => {
      setServerState(s);
      setPage(0);
    },
    [setServerState, setPage],
  );

  React.useEffect(() => {
    const ctl = new AbortController();
    const params = searchParams(filters, page, pageSize);
    // A pause so typing does not send a request per key: a live search costs Hugging Face requests.
    const timer = setTimeout(() => {
      getJson<Result>(`${base}/models?${params}`, ctl.signal)
        .then((r) => {
          setResult(r);
          setError("");
        })
        .catch((e) => {
          if (ctl.signal.aborted) return;
          setResult(null);
          setError(`${errorText(e)} Is the catalog reachable at ${base}? (It is part of the app's Go server: restart it after an update. A standalone one: go run ./cmd/onnx-models, in core/.)`);
        });
    }, 350);
    return () => {
      clearTimeout(timer);
      ctl.abort();
    };
  }, [base, filters, page, pageSize, reload]);

  /** Asks the sources for their lists now. */
  const refresh = async () => {
    try {
      const response = await fetch(`${base}/refresh`, { method: "POST" });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? `${response.status}`);
      setReload((n) => n + 1);
    } catch (e) {
      setError(errorText(e));
    }
  };

  return { server, setServer, base, filters, update, page, setPage, pageSize, setPageSize, facets, result, error, setError, refresh };
};
