import React from "react";
import type { Entry, RowContext } from "./types";

/**
 * How a model stands on this machine (installed, update available, downloading, little disk space left).
 * `children` is what the row offers when there is nothing to say: its Install button, or Open and Remove.
 * Stub: only the children.
 */
export const InstallState = ({ children }: { entry: Entry; ctx: RowContext; children?: React.ReactNode }) => <>{children}</>;
