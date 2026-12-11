import React from "react";
import { button, field, prose } from "./styles";

/** Rows per page the search asks for until another size is chosen. */
export const DEFAULT_PAGE_SIZE = 25;
const PAGE_SIZES = [DEFAULT_PAGE_SIZE, 50, 100];

export type PaginationProps = {
  /** From 0. */
  page: number;
  pageSize: number;
  /** All rows that match: result.total. */
  total: number;
  /** `total` still answers the previous search: do not move the page because of it. */
  stale?: boolean;
  onPage: (page: number) => void;
  /** Also goes back to the first page. */
  onPageSize: (size: number) => void;
};

/** The pager under the table: previous and next, where you are, and how many rows a page holds. */
export const Pagination = ({ page, pageSize, total, stale, onPage, onPageSize }: PaginationProps) => {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  // a refreshed list can be shorter than the page being looked at
  React.useEffect(() => {
    if (!stale && page >= pages) onPage(pages - 1);
  }, [stale, page, pages, onPage]);

  // everything fits the smallest page: nothing to page through or choose
  if (total <= PAGE_SIZES[0]) return null;

  return (
    <nav aria-label="Result pages" className={`${prose} flex flex-wrap items-center gap-3 pt-1`}>
      <button type="button" className={button} disabled={page <= 0} onClick={() => onPage(page - 1)}>
        Previous
      </button>
      <span aria-live="polite">
        Page {Math.min(page + 1, pages)} of {pages}
      </span>
      <button type="button" className={button} disabled={page >= pages - 1} onClick={() => onPage(page + 1)}>
        Next
      </button>
      <label className="flex items-center gap-1 ml-auto">
        Per page
        <select className={field} value={pageSize} onChange={(e) => onPageSize(Number(e.target.value))}>
          {PAGE_SIZES.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
    </nav>
  );
};
