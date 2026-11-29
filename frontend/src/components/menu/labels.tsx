import React from "react";
import { cn } from "../../lib/utils";
import type { Route } from "../Header";

/**
 * Menu labels come straight from the extension catalog: "Bark (uv)",
 * "RVC Training (Not available yet)". The menu shows the name, with
 * "(uv)" dropped (a tooltip says it runs in its own venv) and an unavailable entry greyed and moved to the end.
 */
const SOON = /\s*\(not available yet\)/i;
const UV = /\s*\(uv\)/i;

export const isSoon = (r: Route): boolean => typeof r.text === "string" && SOON.test(r.text);

/** Available entries first, the "not available yet" ones after them. */
export const splitSoon = (routes: Route[]): { ready: Route[]; soon: Route[] } => ({
  ready: routes.filter((r) => !isSoon(r)),
  soon: routes.filter(isSoon),
});

export const orderSoon = (routes: Route[]): Route[] => {
  const { ready, soon } = splitSoon(routes);
  return [...ready, ...soon];
};

export const MenuLabel = ({ text }: { text: Route["text"] }) => {
  if (typeof text !== "string") return <>{text}</>;
  const soon = SOON.test(text);
  const uv = UV.test(text);
  const clean = text.replace(SOON, "").replace(UV, "").trim();
  return (
    <span
      className={cn(soon && "text-gray-400 dark:text-gray-500")}
      title={soon ? "Not available yet" : uv ? "Runs in its own uv venv" : undefined}
    >
      {clean}
    </span>
  );
};
