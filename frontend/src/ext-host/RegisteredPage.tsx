import React from "react";
import { useLocation } from "react-router-dom";
import { Template } from "../components/Template";
import { pageForPath, useExtState } from "./registry";

/**
 * The last route of the table: a path no built-in page answers. It shows the
 * add-on page registered for it, or says there is none. Modules load after the
 * first paint, so while any is still loading the answer waits instead of
 * flashing "not found".
 */
export const RegisteredPage = () => {
  const { pathname } = useLocation();
  const { pages, modules, manifest } = useExtState();
  const page = pageForPath(pages, pathname);
  if (page) {
    const Page = page.component;
    return (
      <Template title={page.title}>
        <Page />
      </Template>
    );
  }
  const waiting = manifest === "pending" || modules.some((m) => m.state === "loading");
  return (
    <Template title="Not found">
      <div className="p-4" data-testid="no-such-page">
        {waiting
          ? "Loading add-ons…"
          : manifest === "blocked"
            ? "There is no page here. This is the control port, which does not load add-ons; one of them may own this address on the normal port."
            : "There is no page here."}
      </div>
    </Template>
  );
};
