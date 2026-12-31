import React from "react";
import { goGetJson } from "../functions/goData";
import { EngineDef, registered } from "./registry";

type Listed = { package: string; name: string };

/**
 * The stage pages of an engine, by its short id (ENGINES) or by its package name. An installed engine that is not in
 * ENGINES gets a definition from the engine list: its package name is its id, it has no generated tab, and the
 * renderer stages say themselves if the tab uses something they do not draw yet. The list is read again when `installed`
 * changes, so an engine installed while its page is open is found without a reload.
 */
export function useEngineDef(idOrPkg: string, installed?: boolean): { def: EngineDef | undefined; loading: boolean } {
  const known = registered(idOrPkg);
  const [listed, setListed] = React.useState<Listed[] | null>(null);
  React.useEffect(() => {
    if (known || !idOrPkg) return;
    let live = true;
    goGetJson<Listed[]>("/api/go-data/engine-list").then(
      (l) => live && setListed(l),
      () => live && setListed([])
    );
    return () => {
      live = false;
    };
  }, [known, idOrPkg, installed]);
  const hit = known ? undefined : listed?.find((e) => e.package === idOrPkg);
  const def = React.useMemo<EngineDef | undefined>(
    () => known ?? (hit ? { id: hit.package, title: hit.name || hit.package, pkg: hit.package } : undefined),
    [known, hit?.package, hit?.name] // eslint-disable-line react-hooks/exhaustive-deps
  );
  return { def, loading: !known && !!idOrPkg && listed === null };
}
