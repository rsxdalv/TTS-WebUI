import React from "react";
import { useLocation, useNavigationType, useSearchParams } from "react-router-dom";
import { initialFilters } from "./filterState";
import { DEFAULT_PAGE_SIZE } from "./Pagination";
import type { Filters } from "./types";

/** What is being searched for: the filters, the page (from 0) and its size. */
export type SearchState = { filters: Filters; page: number; pageSize: number };

/** The name each filter has in the page's address: the catalog's own where it has one. */
const NAMES: Record<keyof Filters, string> = {
  q: "q",
  task: "task",
  origin: "origin",
  family: "family",
  lang: "lang",
  license: "license",
  licenseKnown: "license_known",
  precision: "precision",
  streaming: "streaming",
  minMb: "min_mb",
  maxMb: "max_mb",
  sort: "sort",
  live: "live",
  runnable: "runnable",
  stack: "stack",
};
const KEYS = Object.keys(NAMES) as (keyof Filters)[];
const PAGE_SIZES = [DEFAULT_PAGE_SIZE, 50, 100];
/** Filters that are typed: each keystroke replaces the history entry instead of adding one. */
const TYPED: (keyof Filters)[] = ["q", "family", "lang", "license", "minMb", "maxMb"];

/** The search an address asks for. Anything missing or unreadable is the default. */
export const parseSearch = (params: URLSearchParams): SearchState => {
  const filters: Record<string, string | boolean> = { ...initialFilters };
  for (const key of KEYS) {
    const value = params.get(NAMES[key]);
    if (value === null) continue;
    if (typeof initialFilters[key] === "boolean") {
      if (value === "true" || value === "false") filters[key] = value === "true";
    } else if (key === "minMb" || key === "maxMb") {
      if (/^\d+$/.test(value)) filters[key] = value;
    } else if (key === "sort") {
      if (/^-?[a-z_]+$/.test(value)) filters[key] = value;
    } else filters[key] = value;
  }
  const page = Number(params.get("page") ?? 1);
  const size = Number(params.get("per_page"));
  return {
    filters: filters as Filters,
    page: Number.isInteger(page) && page > 1 ? page - 1 : 0,
    pageSize: PAGE_SIZES.includes(size) ? size : DEFAULT_PAGE_SIZE,
  };
};

/** `current` with the search written into it. Defaults are left out; parameters that are not the search's stay. */
export const writeSearch = ({ filters, page, pageSize }: SearchState, current = new URLSearchParams()): URLSearchParams => {
  const params = new URLSearchParams(current);
  const put = (name: string, value: string, fallback: string) =>
    value === fallback ? params.delete(name) : params.set(name, value);
  for (const key of KEYS) put(NAMES[key], String(filters[key]), String(initialFilters[key]));
  put("page", String(page + 1), "1");
  put("per_page", String(pageSize), String(DEFAULT_PAGE_SIZE));
  return params;
};

/** Marks the history entries written here, to tell them from a link followed to this page. */
const OURS = { onnxSearch: true };

/**
 * The search, kept in the page's address so it can be reloaded, shared and bookmarked. A change of the
 * filters or the size goes back to the first page. The component holds the state (so typing never waits for
 * the router) and writes it to the address; back, forward and links read it from there.
 */
export const useSearchState = () => {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigationType = useNavigationType();
  const [state, setState] = React.useState(() => parseSearch(params));
  // the latest values, so the setters below never change identity
  const stateRef = React.useRef(state);
  const paramsRef = React.useRef(params);
  const setParamsRef = React.useRef(setParams);
  setParamsRef.current = setParams;

  const seen = React.useRef(location.key);
  React.useEffect(() => {
    paramsRef.current = params;
    if (location.key === seen.current) return;
    seen.current = location.key;
    if (navigationType !== "POP" && (location.state as typeof OURS | null)?.onnxSearch) return;
    const next = parseSearch(params);
    stateRef.current = next;
    setState(next);
  }, [location, navigationType, params]);

  const apply = React.useCallback((next: SearchState, replace: boolean) => {
    stateRef.current = next;
    setState(next);
    const written = writeSearch(next, paramsRef.current);
    if (written.toString() === paramsRef.current.toString()) return;
    paramsRef.current = written;
    setParamsRef.current(written, { replace, state: OURS });
  }, []);

  const update = React.useCallback(
    (patch: Partial<Filters>) => {
      const s = stateRef.current;
      const typed = (Object.keys(patch) as (keyof Filters)[]).every((k) => TYPED.includes(k));
      apply({ ...s, filters: { ...s.filters, ...patch }, page: 0 }, typed);
    },
    [apply],
  );
  // only going forward adds history: the pager also moves back by itself when a list got shorter, and an
  // entry for that would make the browser's Back button bounce
  const setPage = React.useCallback(
    (page: number) => apply({ ...stateRef.current, page }, page <= stateRef.current.page),
    [apply],
  );
  const setPageSize = React.useCallback((pageSize: number) => apply({ ...stateRef.current, pageSize, page: 0 }, false), [apply]);
  return { ...state, update, setPage, setPageSize };
};
