import React from "react";
import { initialFilters } from "./filterState";
import { DEFAULT_PAGE_SIZE } from "./Pagination";
import type { Filters } from "./types";

/**
 * What is being searched for: the filters, the page (from 0) and its size. A change of the filters or the size
 * goes back to the first page. Stub: kept in the component, not in the page's address.
 */
export const useSearchState = () => {
  const [filters, setFilters] = React.useState<Filters>(initialFilters);
  const [page, setPage] = React.useState(0);
  const [pageSize, setPageSizeState] = React.useState(DEFAULT_PAGE_SIZE);
  const update = React.useCallback((patch: Partial<Filters>) => {
    setFilters((f) => ({ ...f, ...patch }));
    setPage(0);
  }, []);
  const setPageSize = React.useCallback((n: number) => {
    setPageSizeState(n);
    setPage(0);
  }, []);
  return { filters, update, page, setPage, pageSize, setPageSize };
};
