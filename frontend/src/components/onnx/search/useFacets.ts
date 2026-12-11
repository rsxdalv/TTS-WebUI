import React from "react";
import { getJson } from "./api";
import type { Facets, Filters } from "./types";

/**
 * The counts behind the filter choices. The catalog's /facets takes the filters of /models (api.ts filterParams);
 * stub: they are not sent, so the counts are of the whole catalog.
 */
export const useFacets = (base: string, _filters: Filters, reload: number): Facets | null => {
  const [facets, setFacets] = React.useState<Facets | null>(null);
  React.useEffect(() => {
    const ctl = new AbortController();
    getJson<Facets>(`${base}/facets`, ctl.signal)
      .then(setFacets)
      .catch(() => setFacets(null));
    return () => ctl.abort();
  }, [base, reload]);
  return facets;
};
