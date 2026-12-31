import React from "react";
import { client } from "../pages/launcher/client";

/** `app` (the address the launcher gives for the app) as this browser reaches it, at the page it is on now. */
export const samePageOn = (app: string, here: Pick<Location, "hostname" | "pathname" | "search">): string => {
  const u = new URL(app);
  u.hostname = here.hostname;
  u.pathname = here.pathname;
  u.search = here.search;
  return u.href;
};

/**
 * This page on the normal port, for the control port to link to; "" while unknown or off. The launcher's API says where
 * the app is (its port, and http or https), and answers only while the app does, so it is asked until it has.
 */
export function useNormalUrl(on: boolean): string {
  const [app, setApp] = React.useState("");
  React.useEffect(() => {
    if (!on || app) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const ask = async () => {
      let url = "";
      try {
        const r = await client("/api/app/link");
        if (r.ok) url = ((await r.json()) as { url?: string }).url ?? "";
      } catch {
        // asked again below
      }
      if (!live) return;
      if (url) setApp(url);
      else timer = setTimeout(ask, 3000);
    };
    ask();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [on, app]);
  return on && app ? samePageOn(app, window.location) : "";
}
