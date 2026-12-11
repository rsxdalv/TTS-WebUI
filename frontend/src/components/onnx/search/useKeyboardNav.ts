import React from "react";
import type { Entry } from "./types";

/** Moving between rows with the arrow keys; Enter opens one. Returns the extra attributes of each row. Stub. */
export const useKeyboardNav = (_: { items: Entry[]; onOpen: (e: Entry) => void }) => ({
  rowProps: React.useCallback((_e: Entry): React.HTMLAttributes<HTMLTableRowElement> => ({}), []),
});
