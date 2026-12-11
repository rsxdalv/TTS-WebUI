/** Rows per page the search asks for. Unit 10 sets it to 25, with up to 100 to choose. */
export const DEFAULT_PAGE_SIZE = 100;

export type PaginationProps = {
  /** From 0. */
  page: number;
  pageSize: number;
  /** All rows that match: result.total. */
  total: number;
  onPage: (page: number) => void;
  /** Also goes back to the first page. */
  onPageSize: (size: number) => void;
};

/** The pager under the table. Unit 10 draws it. */
export const Pagination = (_: PaginationProps) => null;
