import type { Entry, RowContext } from "./types";

export type DetailDrawerProps = {
  /** The chosen row; null = closed. */
  entry: Entry | null;
  ctx: RowContext;
  /** The catalog server, for /files and /pin. */
  base: string;
  onClose: () => void;
};

/** Everything about one model, at the side of the page. Stub: not drawn. */
export const DetailDrawer = (_: DetailDrawerProps) => null;
