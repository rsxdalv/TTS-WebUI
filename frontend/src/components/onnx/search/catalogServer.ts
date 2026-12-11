import React from "react";
import { DEFAULT_SERVER } from "./api";

/** The catalog server the searcher asks, and how to change it. */
export const useCatalogServer = (): [string, (server: string) => void] => React.useState(DEFAULT_SERVER);
