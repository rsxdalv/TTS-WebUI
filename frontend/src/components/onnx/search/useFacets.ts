import React from "react";
import { filterParams, getJson } from "./api";
import type { Facets, Filters } from "./types";

/**
 * The counts behind the filter choices, for the filters as they are set: /facets takes the filters of /models
 * (api.ts filterParams). The last counts stay up while new ones are asked for.
 */
export const useFacets = (base: string, filters: Filters, reload: number): Facets | null => {
  const [facets, setFacets] = React.useState<Facets | null>(null);
  // the order and the page are not in it, so changing them asks nothing
  const query = filterParams(filters).toString();
  const first = React.useRef(true);
  React.useEffect(() => {
    const ctl = new AbortController();
    // a pause so typing does not send a request per key, as the search has (useSearch.ts)
    const timer = setTimeout(
      () => {
        first.current = false;
        getJson<Facets>(`${base}/facets?${query}`, ctl.signal)
          .then(setFacets)
          .catch(() => {
            if (!ctl.signal.aborted) setFacets(null);
          });
      },
      first.current ? 0 : 350,
    );
    return () => {
      clearTimeout(timer);
      ctl.abort();
    };
  }, [base, query, reload]);
  return facets;
};
