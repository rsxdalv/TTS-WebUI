import React from "react";
import { errorText } from "../../../functions/goData";
import { DEFAULT_SERVER, getJson, searchParams } from "./api";
import { DEFAULT_PAGE_SIZE } from "./Pagination";
import { RUNNABLE_DEFAULT } from "./RunnableFilter";
import { STACK_DEFAULT } from "./StackRow";
import type { Facets, Filters, Result } from "./types";

const initialFilters: Filters = {
  q: "",
  task: "",
  origin: "",
  family: "",
  lang: "",
  license: "",
  minMb: "",
  maxMb: "",
  sort: "downloads",
  live: true,
  runnable: RUNNABLE_DEFAULT,
  stack: STACK_DEFAULT,
};

/** The search: which catalog, the filters and the page asked of it, and what it answered. */
export const useSearch = () => {
  const [server, setServerState] = React.useState(DEFAULT_SERVER);
  const [filters, setFilters] = React.useState<Filters>(initialFilters);
  /** From 0. */
  const [page, setPage] = React.useState(0);
  const [pageSize, setPageSizeState] = React.useState(DEFAULT_PAGE_SIZE);
  const [facets, setFacets] = React.useState<Facets | null>(null);
  const [result, setResult] = React.useState<Result | null>(null);
  const [error, setError] = React.useState("");
  const [reload, setReload] = React.useState(0);

  const base = server.trim().replace(/\/+$/, "");

  // a new question starts at its first page
  const update = React.useCallback((patch: Partial<Filters>) => {
    setFilters((f) => ({ ...f, ...patch }));
    setPage(0);
  }, []);
  const setServer = React.useCallback((s: string) => {
    setServerState(s);
    setPage(0);
  }, []);
  const setPageSize = React.useCallback((n: number) => {
    setPageSizeState(n);
    setPage(0);
  }, []);

  React.useEffect(() => {
    const ctl = new AbortController();
    getJson<Facets>(`${base}/facets`, ctl.signal)
      .then(setFacets)
      .catch(() => setFacets(null));
    return () => ctl.abort();
  }, [base, reload]);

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
