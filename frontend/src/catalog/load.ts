import React from "react";
import { errorText, goGetJson } from "../functions/goData";
import { parseCatalog } from "./model";
import type { Catalog } from "./types";

/** The Go side's catalog (extensions merged like the web catalog's extensions-data.ts, the broken ones apart). */
export const CATALOG_PATH = "/api/go-data/extensions/catalog";

/** Where "open the online catalog" goes. */
export const ONLINE_CATALOG_URL = "https://rsxdalv.github.io/tts-webui-extension-catalog/";

export type FetchJson = (path: string) => Promise<unknown>;

/** Reads the catalog. `fetchJson` is for tests and for a stand-in until the endpoint exists. */
export const loadCatalog = async (fetchJson: FetchJson = (p) => goGetJson<unknown>(p)): Promise<Catalog> =>
  parseCatalog(await fetchJson(CATALOG_PATH));

export type CatalogState =
  | { status: "loading" }
  | { status: "error"; error: string }
  | { status: "ready"; catalog: Catalog };

/** The catalog for a page: loads once, `reload` loads again (an unmounted page ignores a late answer). */
export const useCatalog = (fetchJson?: FetchJson): { state: CatalogState; reload: () => void } => {
  const [state, setState] = React.useState<CatalogState>({ status: "loading" });
  const [round, setRound] = React.useState(0);
  const fetcher = React.useRef(fetchJson);
  fetcher.current = fetchJson;

  React.useEffect(() => {
    let live = true;
    setState({ status: "loading" });
    loadCatalog(fetcher.current).then(
      (catalog) => live && setState({ status: "ready", catalog }),
      (e) => live && setState({ status: "error", error: errorText(e) })
    );
    return () => {
      live = false;
    };
  }, [round]);

  return { state, reload: React.useCallback(() => setRound((n) => n + 1), []) };
};
