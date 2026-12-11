// The two things that are installed but are not in the extension list: add-on modules and extension pages. Their lists
// are readable on both ports. For pages that show everything (the merged catalog, Only Installed).
import { useCallback, useEffect, useState } from "react";
import type { InstalledPage } from "../../../ext-pages/manage";
import { errorText, goGetJson } from "../../../functions/goData";

export type AddOnModule = {
  id: string;
  name: string;
  dir: string;
  entry: string;
  host_api: number;
  build: string;
  problem?: string;
};

function useGoList<T>(url: string, pick: (answer: any) => T[]) {
  const [items, setItems] = useState<T[] | null>(null);
  const [error, setError] = useState("");
  const reload = useCallback(async () => {
    try {
      setItems(pick(await goGetJson<unknown>(url)) ?? []);
      setError("");
    } catch (e) {
      setItems([]);
      setError(errorText(e));
    }
    // pick is a constant function of the caller below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);
  useEffect(() => {
    reload();
  }, [reload]);
  return { items, error, reload };
}

export const useAddOnModules = () => useGoList<AddOnModule>("/api/go-data/add-ons", (a) => a.add_ons);

/** An installed one opens at /react/ext-page/<id> (on the normal port). */
export const useInstalledExtPages = () => useGoList<InstalledPage>("/api/go-data/ext-pages", (a) => a.pages);
